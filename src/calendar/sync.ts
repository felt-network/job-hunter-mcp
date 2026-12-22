import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Busy, Hunt, Meeting } from '../hunt.ts'
import { CalDav, type CalDavLogin } from './caldav.ts'
import { Google, type GoogleClient, type GoogleLogin } from './google.ts'
import { readEvents } from './ics.ts'

export type Found = { there: false } | { there: true, starts: string, ends: string }
export interface Calendar {
  list(): Promise<{ url: string, name: string, colour: string | null }[]>
  busy(from: Date, to: Date): Promise<Omit<Busy, 'cal'>[]>
  save(m: Meeting): Promise<string>
  remove(m: Meeting): Promise<void>
  find(m: Meeting): Promise<Found>
}
export type AgentLogin = { kind: 'agent', name: string }
export type Login = CalDavLogin | GoogleLogin | AgentLogin
export type Secrets = { calendar?: Login, google_client?: GoogleClient, read_only?: { url: string, name: string }[] }

export class Vault {
  private readonly path: string
  constructor(home: string) { this.path = join(home, 'credentials.json') }
  read(): Secrets { return existsSync(this.path) ? JSON.parse(readFileSync(this.path, 'utf8')) as Secrets : {} }
  write(s: Secrets): void {
    const next = `${this.path}.${process.pid}.new`
    writeFileSync(next, JSON.stringify(s, null, 2), { mode: 0o600 })
    chmodSync(next, 0o600)
    renameSync(next, this.path)
  }
}

export const openCalendar = (l: CalDavLogin | GoogleLogin): Calendar => (l.kind === 'google' ? new Google(l) : new CalDav(l))

const PAST = 7, AHEAD = 60, DAY = 86_400_000
export type SyncReport = { saved: number, removed: number, moved: string[], deleted: string[], busy: number, errors: string[] }

export async function readFeed(url: string, get: typeof fetch = fetch): Promise<string> {
  const at = url.trim().replace(/^webcals?:\/\//i, 'https://')
  if (!/^https:\/\//i.test(at)) throw new Error('A calendar link has to start with https:// or webcal://.')
  const res = await get(at, { signal: AbortSignal.timeout(25_000) })
  if (!res.ok) throw new Error(`The calendar link answered ${res.status}.`)
  const text = await res.text()
  if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('That link is a web page, not a calendar. It should end in .ics.')
  return text
}

export class CalendarSync {
  private running: Promise<SyncReport> | null = null
  private readonly hunt: Hunt
  private readonly vault: Vault
  private readonly open: typeof openCalendar
  private readonly get: typeof fetch
  constructor(hunt: Hunt, vault: Vault, open = openCalendar, get: typeof fetch = fetch) { this.hunt = hunt; this.vault = vault; this.open = open; this.get = get }

  status(): { kind: 'google' | 'caldav' | 'agent' | 'none', name: string | null, synced_at: string | null, error: string | null, read_only: string[], waiting: number } {
    const s = this.vault.read()
    return {
      kind: s.calendar?.kind ?? 'none', name: s.calendar?.name ?? null, synced_at: this.hunt.setting('calendar_synced_at'), error: this.hunt.setting('calendar_error'),
      read_only: (s.read_only ?? []).map(r => r.name), waiting: this.hunt.pendingForCalendar().length,
    }
  }
  sync(): Promise<SyncReport> {
    this.running ??= this.once().finally(() => { this.running = null })
    return this.running
  }

  private async once(): Promise<SyncReport> {
    const s = this.vault.read(), now = this.hunt.now(), from = new Date(now.getTime() - PAST * DAY), to = new Date(now.getTime() + AHEAD * DAY)
    const out: SyncReport = { saved: 0, removed: 0, moved: [], deleted: [], busy: 0, errors: [] }
    if (s.calendar && s.calendar.kind !== 'agent') {
      const cal = this.open(s.calendar), key = `main:${s.calendar.name}`
      try {
        for (const m of this.hunt.meetings(now.toISOString(), to.toISOString())) {
          if (m.state !== 'booked' || m.cal_state !== 'synced' || !m.cal_ref) continue
          const there = await cal.find(m)
          if (!there.there) { this.hunt.calendarRemoved(m.id); out.deleted.push(m.title) }
          else if (there.starts !== this.hunt.forCalendar(m).starts || there.ends !== m.ends) { this.hunt.calendarMoved(m.id, there.starts, there.ends); out.moved.push(m.title) }
        }
        for (const m of this.hunt.pendingForCalendar()) {
          try {
            if (m.state === 'cancelled') { if (m.cal_ref) { await cal.remove(m); out.removed++ } this.hunt.setCal(m.id, 'synced', m.cal_ref) }
            else { this.hunt.setCal(m.id, 'synced', await cal.save(this.hunt.forCalendar(m))); out.saved++ }
          }
          catch (e) { this.hunt.setCal(m.id, 'error', m.cal_ref, (e as Error).message); throw e }
        }
        const busy = await cal.busy(from, to)
        this.hunt.setBusy(key, busy)
        out.busy += busy.length
      }
      catch (e) { out.errors.push(say(e)) }
    }
    for (const r of s.read_only ?? []) {
      try { const rows = readEvents(await readFeed(r.url, this.get), from, to); this.hunt.setBusy(`link:${r.name}`, rows); out.busy += rows.length }
      catch (e) { out.errors.push(`${r.name}: ${say(e)}`) }
    }
    this.hunt.set('calendar_error', out.errors.length ? out.errors.join(' ') : null)
    if (!out.errors.length && (s.calendar || s.read_only?.length)) this.hunt.set('calendar_synced_at', this.hunt.now().toISOString())
    return out
  }

  async connect(login: CalDavLogin | GoogleLogin): Promise<void> {
    await this.open(login).busy(this.hunt.now(), new Date(this.hunt.now().getTime() + DAY))
    this.forget()
    this.vault.write({ ...this.vault.read(), calendar: login })
    await this.sync()
  }
  useAgent(): void { this.forget(); this.vault.write({ ...this.vault.read(), calendar: { kind: 'agent', name: 'your agent\'s calendar tool' } }) }
  disconnect(): void { this.forget(); const { calendar: _, ...rest } = this.vault.read(); this.vault.write(rest) }
  private forget(): void {
    const old = this.vault.read().calendar
    if (old) this.hunt.dropBusy(old.kind === 'agent' ? 'agent' : `main:${old.name}`)
    this.hunt.db.exec(`update meetings set cal_state = case when state = 'cancelled' then 'synced' else 'pending' end, cal_ref = null, cal_error = null`)
    this.hunt.set('calendar_synced_at', null); this.hunt.set('calendar_error', null)
  }
  async addFeed(url: string, name: string): Promise<number> {
    const now = this.hunt.now(), rows = readEvents(await readFeed(url, this.get), new Date(now.getTime() - PAST * DAY), new Date(now.getTime() + AHEAD * DAY))
    const s = this.vault.read()
    this.vault.write({ ...s, read_only: [...(s.read_only ?? []).filter(r => r.name !== name), { url, name }] })
    this.hunt.setBusy(`link:${name}`, rows)
    this.hunt.set('calendar_synced_at', now.toISOString())
    return rows.length
  }
  dropFeed(name: string): void {
    const s = this.vault.read()
    this.vault.write({ ...s, read_only: (s.read_only ?? []).filter(r => r.name !== name) })
    this.hunt.dropBusy(`link:${name}`)
  }
}

const say = (e: unknown): string => {
  const x = e as Error & { cause?: { code?: string } }
  if (x.name === 'TimeoutError') return 'The calendar didn\'t answer in time.'
  if (x.cause?.code) return `The calendar can't be reached (${x.cause.code}).`
  return x.message
}
