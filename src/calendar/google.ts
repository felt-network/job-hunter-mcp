import { createHash, randomBytes } from 'node:crypto'
import type { Busy, Meeting } from '../hunt.ts'
import { meetingText } from './ics.ts'
import { onCalendar } from './link.ts'
import type { Calendar, Found } from './sync.ts'

export type GoogleLogin = { kind: 'google', client_id: string, client_secret: string, refresh_token: string, calendar: string, name: string }
export type GoogleClient = { client_id: string, client_secret: string }
export type Urls = { auth: string, token: string, api: string }

export const GOOGLE: Urls = { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', api: 'https://www.googleapis.com/calendar/v3' }
export const SCOPES = ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly']

export function startSignIn(client: GoogleClient, redirect: string, urls = GOOGLE): { url: string, state: string, verifier: string } {
  const verifier = randomBytes(48).toString('base64url'), state = randomBytes(24).toString('base64url')
  const q = new URLSearchParams({ client_id: client.client_id, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', state, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') })
  return { url: `${urls.auth}?${q}`, state, verifier }
}

export async function finishSignIn(client: GoogleClient, code: string, verifier: string, redirect: string, get: typeof fetch = fetch, urls = GOOGLE): Promise<string> {
  const res = await get(urls.token, { method: 'POST', signal: AbortSignal.timeout(20_000), body: new URLSearchParams({ client_id: client.client_id, client_secret: client.client_secret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect }) })
  const d = await res.json() as { refresh_token?: string, scope?: string, error_description?: string, error?: string }
  if (!res.ok) throw new Error(`Google refused the sign-in: ${d.error_description ?? d.error ?? res.status}`)
  if (!d.scope?.includes(SCOPES[0]!)) throw new Error('Google signed you in without calendar access. Connect again and tick the calendar boxes.')
  if (!d.refresh_token) throw new Error('Google signed you in but gave no lasting access. Remove job-hunter at myaccount.google.com/permissions and connect again.')
  return d.refresh_token
}

type Item = { id: string, iCalUID: string, status: string, summary?: string, transparency?: string, start?: { dateTime?: string, date?: string }, end?: { dateTime?: string, date?: string } }

export class Google implements Calendar {
  private token: { value: string, until: number } | null = null
  readonly login: GoogleLogin
  private readonly get: typeof fetch
  private readonly urls: Urls
  constructor(login: GoogleLogin, get: typeof fetch = fetch, urls = GOOGLE) { this.login = login; this.get = get; this.urls = urls }

  private async access(): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value
    const res = await this.get(this.urls.token, { method: 'POST', signal: AbortSignal.timeout(20_000), body: new URLSearchParams({ client_id: this.login.client_id, client_secret: this.login.client_secret, refresh_token: this.login.refresh_token, grant_type: 'refresh_token' }) })
    const d = await res.json() as { access_token?: string, expires_in?: number, error?: string }
    if (!res.ok || !d.access_token) throw new Error(d.error === 'invalid_grant' ? 'Google has ended the sign-in. Connect Google Calendar again on the Setup page.' : `Google answered ${res.status} to the sign-in.`)
    this.token = { value: d.access_token, until: Date.now() + ((d.expires_in ?? 0) - 120) * 1000 }
    return d.access_token
  }
  private async call(method: string, path: string, body?: unknown): Promise<Response> {
    return this.get(`${this.urls.api}${path}`, { method, signal: AbortSignal.timeout(25_000), headers: { authorization: `Bearer ${await this.access()}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  }
  private async ok(res: Response, doing: string): Promise<any> {
    if (!res.ok) { const d = await res.json().catch(() => ({})) as { error?: { message?: string } }; throw new Error(`Google answered ${res.status} when ${doing}${d.error?.message ? `: ${d.error.message}` : '.'}`) }
    return res.status === 204 ? null : res.json()
  }
  private get cal(): string { return `/calendars/${encodeURIComponent(this.login.calendar)}/events` }

  async list() {
    const d = await this.ok(await this.call('GET', '/users/me/calendarList?minAccessRole=writer'), 'listing calendars')
    return (d.items as { id: string, summary: string, summaryOverride?: string, backgroundColor?: string, primary?: boolean }[]).map(c => ({ url: c.primary ? 'primary' : c.id, name: c.summaryOverride ?? c.summary, colour: c.backgroundColor ?? null }))
  }
  async busy(from: Date, to: Date): Promise<Omit<Busy, 'cal'>[]> {
    const out: Omit<Busy, 'cal'>[] = []
    let page = ''
    do {
      const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', maxResults: '2500', ...(page ? { pageToken: page } : {}) })
      const d = await this.ok(await this.call('GET', `${this.cal}?${q}`), 'reading the calendar') as { items: Item[], nextPageToken?: string }
      for (const e of d.items) {
        const s = e.start?.dateTime ?? e.start?.date, f = e.end?.dateTime ?? e.end?.date
        if (e.status === 'cancelled' || e.transparency === 'transparent' || !s || !f) continue
        out.push({ uid: e.iCalUID, title: e.summary ?? 'Busy', starts: new Date(s).toISOString(), ends: new Date(f).toISOString(), all_day: Number(!e.start?.dateTime) })
      }
      page = d.nextPageToken ?? ''
    } while (page)
    return out
  }
  async save(m: Meeting): Promise<string> {
    const body = {
      summary: onCalendar(m), description: meetingText(m), ...(m.link ? { location: m.link } : {}), start: { dateTime: m.starts }, end: { dateTime: m.ends },
      reminders: { useDefault: false, overrides: (JSON.parse(m.alerts) as number[]).map(minutes => ({ method: 'popup', minutes })) },
    }
    const change = async (id: string) => { await this.ok(await this.call('PATCH', `${this.cal}/${encodeURIComponent(id)}`, { ...body, status: 'confirmed' }), 'changing the event'); return id }
    if (m.cal_ref) return change(m.cal_ref)
    const id = createHash('sha256').update(m.uid).digest('hex').slice(0, 40)
    const res = await this.call('POST', this.cal, { ...body, id })
    if (res.status === 409) return change(id)
    await this.ok(res, 'adding the event')
    return id
  }
  async remove(m: Meeting): Promise<void> {
    if (!m.cal_ref) return
    const res = await this.call('DELETE', `${this.cal}/${encodeURIComponent(m.cal_ref)}`)
    if (res.status !== 404 && res.status !== 410) await this.ok(res, 'deleting the event')
  }
  async find(m: Meeting): Promise<Found> {
    const res = await this.call('GET', `${this.cal}/${encodeURIComponent(m.cal_ref!)}`)
    if (res.status === 404 || res.status === 410) return { there: false }
    const e = await this.ok(res, 'reading the event') as Item
    if (e.status === 'cancelled' || !e.start?.dateTime || !e.end?.dateTime) return { there: false }
    return { there: true, starts: new Date(e.start.dateTime).toISOString(), ends: new Date(e.end.dateTime).toISOString() }
  }
}
