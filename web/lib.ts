import type { Change } from '../src/changes.ts'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Ask, Looking, Wish, Answer, GotTo, No, Resume, Busy, Fit, Hold, HuntEvent, Job, Meeting, Stage, Tab, Task, Gap, Full } from '../src/hunt.ts'
import type { Page, Search } from '../src/boards.ts'
import type { Corner } from '../src/corners.ts'
import type { Insights } from '../src/insights.ts'
import type { Rules } from '../src/rules.ts'
import { landOf, US } from '../src/land.ts'
import type { Copy } from '../src/copies.ts'
import { makeAsk } from './signed-in.ts'

export type { Gap, GotTo, No, Resume, Ask, Answer, Busy, Hold, HuntEvent, Insights, Job, Meeting, Rules, Stage, Tab }
export type CalStatus = { kind: 'google' | 'caldav' | 'agent' | 'none', name: string | null, synced_at: string | null, error: string | null, read_only: string[], waiting: number }
export type State = {
  now: string, version: string, demo: boolean, set_up: boolean, agent_seen: boolean, has_resume: boolean, next_resume: { text: string, why: string, at: string, changes: Change[] } | null, asked: { company: string, title: string, at: string, asked: string, job_id: number | null }[], mail_read: string | null, stopped: Ask[], mended: string | null, offered: Job[], took: { job: Job, others: Job[] } | null, hours_guessed: boolean, zone_doubt: { place: string, zone: string } | null, rules: Rules, counts: Record<Tab, number>, asks: (Ask & { jobs: Job[], said: { question: string, answer: string }[] })[], to_send: (Ask & { job: Job, unsure: boolean, has_it: boolean })[], listening: boolean, wish: Wish | null, looking: Looking | null, just_said: { question: string, answer: string, at: string } | null, went: { id: number, at: string }[], to_apply: number[], started: number[], taken_off: { job_id: number, company: string, role: string, why: string, at: string }[], hand: (Job & { changed: string | null })[], to_nudge: number[], to_decide: { rows: Job[], total: number }, full: Full[], gaps: Gap[], owed: (HuntEvent & { job: Job })[], unsettled: (HuntEvent & { job: Job })[], tasks: (Task & { job: Job })[], unfinished: Meeting[],
  meetings: (Meeting & { job: Job | null })[], unsure: { id: number, question: string, answer: string | null, note: string | null, from: string }[], holds: (Hold & { company: string | null, notes?: boolean })[], offers: (Hold & { company: string | null, notes?: boolean })[], recent: (HuntEvent & { company: string | null, role: string | null, got_to: GotTo | null })[], calendar: CalStatus, boards: number, pages_due: Page[], searches: Search[], corners: Corner[], claim: { from: string, to: string } | null, old_profiles: string[],
}
export type Setup = { on_phone: boolean, hosted: string | null, phone: { on: boolean, links: { url: string, anywhere: boolean }[], wall: { kind: 'ask' | 'shut', command: string | null } | null } | null, url: string, mcp: string, feed: string, calendar: CalStatus, google_ready: boolean, google_redirect: string, pages: Page[], boards: { ats: string, board: string, company: string | null, read_at: string | null, jobs_seen: number | null, error: string | null }[], ready: { tech: number, everyday: number }, grown: { which: 'tech' | 'everyday', more: number }[], applied: number, home: string | null, feeds: string[], copies: Copy[] }

const { ask: askOnce, signInAt } = makeAsk((path, init) => fetch(path, init), job => 'locks' in navigator ? navigator.locks.request('job-hunter-sign-in', job) as ReturnType<typeof job> : job())
export { signInAt }
let waiting: number | undefined
const lookAgain = (): void => { if (document.hidden) { waiting = window.setTimeout(lookAgain, 5000); return } waiting = undefined; tell() }
const ask: typeof askOnce = async (path, init) => {
  try { return await askOnce(path, init) }
  finally { if (signInAt() !== null) waiting ??= window.setTimeout(lookAgain, 5000) }
}

async function read<T>(res: Response): Promise<T> {
  const d = await res.json() as T & { error?: string }
  if (!res.ok) throw new Error(d.error ?? `The dashboard answered ${res.status}.`)
  return d
}
export const load = async <T>(path: string): Promise<T> => read<T>(await ask(path))
export const act = async <T = unknown>(name: string, body: unknown = {}): Promise<T> => read<T>(await ask(`/api/do/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))

export const send = async <T>(path: string, file: File | null): Promise<T> => read<T>(await ask(path, { method: 'POST', headers: { 'content-type': 'application/x-job-hunt-backup' }, body: file }))

const listeners = new Set<() => void>()
let link: 'on' | 'off' = 'on', slip: number | undefined
const tell = (): void => { for (const l of listeners) l() }
export function listen(): void {
  const live = new EventSource('/api/live')
  live.onmessage = tell
  live.onopen = () => { if (slip === undefined) return; clearTimeout(slip); slip = undefined; link = 'on'; tell() }
  live.onerror = () => {
    slip ??= window.setTimeout(() => { link = 'off'; tell() }, 5000)
    if (live.readyState === EventSource.CLOSED) setTimeout(() => { ask('/api/state').catch(() => null).finally(listen) }, signInAt() === null ? 1000 : 15_000)
  }
}
export const connected = (): boolean => link === 'on'

export function useData<T>(path: string): { data: T | null, error: string | null, reload: () => void } {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState<string | null>(null), [n, setN] = useState(0), asked = useRef(path)
  useEffect(() => { const l = () => setN(x => x + 1); listeners.add(l); return () => { listeners.delete(l) } }, [])
  useEffect(() => {
    let off = false
    if (asked.current !== path) { asked.current = path }
    load<T>(path).then((d) => { if (!off) { setData(d); setError(null) } }, (e: Error) => { if (!off && (path === '/api/state' || signInAt() === null)) setError(connected() || signInAt() !== null ? e.message : 'The dashboard has stopped. Start job-hunter-mcp again and this page comes back by itself.') })
    return () => { off = true }
  }, [path, n])
  return { data, error, reload: () => setN(x => x + 1) }
}

export function useAct(): { busy: boolean, problem: string | null, run: (name: string, body?: unknown) => Promise<unknown>, clear: () => void } {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null)
  return {
    busy, problem, clear: () => setProblem(null),
    run: async (name, body = {}) => {
      setBusy(true); setProblem(null)
      try { const r = await act(name, body); for (const l of listeners) l(); return r ?? true }
      catch (e) { setProblem((e as Error).message); return undefined }
      finally { setBusy(false) }
    },
  }
}

let zone = Intl.DateTimeFormat().resolvedOptions().timeZone
export const useZone = (z: string): void => { zone = z }
let land = US
export const useLand = (r: Rules): void => { land = landOf(r) }
export const cv = (): string => land.cv
export const sign = (): string => land.sign
const fmt = (o: Intl.DateTimeFormatOptions) => (at: string | Date) => new Intl.DateTimeFormat(undefined, { timeZone: zone, ...o }).format(new Date(at))
export const clock = (at: string | Date): string => fmt({ hour: 'numeric', minute: '2-digit' })(at)
export const timeKnown = (at: string | Date): string => { const t = clock(at); return t === '12:00 AM' ? '' : t }
export const weekdayName = (at: string | Date): string => fmt({ weekday: 'long' })(at)
const far = (at: string | Date): boolean => Math.abs(Date.now() - new Date(at).getTime()) > 300 * 86_400_000
export const shortDay = (at: string | Date): string => fmt(far(at) ? { month: 'short', day: 'numeric', year: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' })(at)
export const monthDay = (at: string | Date): string => fmt({ month: 'short', day: 'numeric', ...(far(at) ? { year: 'numeric' } : {}) })(at)
export const dateKey = (at: string | Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at))
export const localInput = (at: string): string => `${dateKey(at)}T${new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at))}`

export function dayWord(at: string, now: string): string {
  const days = Math.round((Date.parse(`${dateKey(at)}T12:00Z`) - Date.parse(`${dateKey(now)}T12:00Z`)) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  return days > 1 && days < 7 ? weekdayName(at) : shortDay(at)
}
export function byDay(day: string, now: string): string {
  const at = Date.parse(`${day}T12:00Z`), days = Math.round((at - Date.parse(`${dateKey(now)}T12:00Z`)) / 86_400_000)
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...(Math.abs(days) < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' }) }).format(at)
}
export function since(at: string, now: string | Date): string {
  const min = Math.max(0, (new Date(now).getTime() - new Date(at).getTime()) / 60_000)
  if (min < 2) return 'just now'
  if (min < 60) return `${Math.round(min)} minutes`
  if (min < 48 * 60) { const h = Math.round(min / 60); return `${h} ${h === 1 ? 'hour' : 'hours'}` }
  return `${Math.round(min / 1440)} days`
}
export const daysSince = (at: string, now: string | Date): number => (new Date(now).getTime() - new Date(at).getTime()) / 86_400_000
export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`
export const payText = (j: Pick<Job, 'pay_min' | 'pay_max' | 'pay_currency' | 'pay_per'>): string | null => {
  if (j.pay_max === null && j.pay_min === null) return null
  const sign = j.pay_currency === 'GBP' ? '£' : j.pay_currency === 'EUR' ? '€' : j.pay_currency === 'USD' || j.pay_currency === 'CAD' ? '$' : ''
  const n = (x: number) => (x >= 1000 ? `${Math.round(x / 1000)}K` : Number.isInteger(x) ? String(x) : x.toFixed(2))
  return `${sign}${[...new Set([j.pay_min, j.pay_max].filter(x => x !== null).map(n))].join('–')}${j.pay_per === 'hour' ? ' an hour' : ''}`
}
const YEAR = 2080
type Paid = Pick<Job, 'pay_min' | 'pay_max' | 'pay_currency' | 'pay_per'>
const ofOne = (j: Paid): number => (j.pay_currency && j.pay_currency !== land.currency ? 0 : (j.pay_max ?? j.pay_min ?? 0) * (j.pay_per === 'hour' ? YEAR : 1))
export const worth = (jobs: Paid[]): number => Math.max(0, ...jobs.map(ofOne))
export const atStake = (jobs: Paid[]): string | null => {
  const top = [...jobs].sort((a, b) => ofOne(b) - ofOne(a))[0], best = top && { ...top, pay_currency: top.pay_currency ?? land.currency }
  return !best || ofOne(best) === 0 ? null : jobs.length === 1 ? payText(best) : `up to ${payText({ ...best, pay_min: null, pay_max: best.pay_max ?? best.pay_min })}`
}
export const byYear = (j: Pick<Job, 'pay_min' | 'pay_max' | 'pay_currency' | 'pay_per'>, r: Rules): string | null => (j.pay_per !== 'hour' || r.pay_floor === null || r.hourly_floor !== null ? null : payText({ pay_min: j.pay_min && j.pay_min * YEAR, pay_max: j.pay_max && j.pay_max * YEAR, pay_currency: j.pay_currency, pay_per: 'year' }))
export const payFor = (j: Pick<Job, 'pay_min' | 'pay_max' | 'pay_currency' | 'pay_per'>, r: Rules): string | null => { const p = payText(j), y = byYear(j, r); return p && y ? `${p}, about ${y} a year full time` : p }
export const floorText = (r: Rules): string | null => (r.pay_floor !== null ? payText({ pay_min: null, pay_max: r.pay_floor, pay_currency: land.currency, pay_per: 'year' }) : r.hourly_floor !== null ? payText({ pay_min: null, pay_max: r.hourly_floor, pay_currency: land.currency, pay_per: 'hour' }) : null)
export const underFloor = (j: Pick<Job, 'pay_max' | 'pay_per' | 'pay_currency'>, r: Rules): string | null => {
  const floor = j.pay_per === 'hour' ? r.hourly_floor : r.pay_floor
  if (floor === null || j.pay_max === null || j.pay_max >= floor || (j.pay_currency && j.pay_currency !== land.currency)) return null
  return `It pays at most ${payText({ pay_min: null, pay_max: j.pay_max, pay_currency: j.pay_currency, pay_per: j.pay_per })}. Your lowest is ${payText({ pay_min: null, pay_max: floor, pay_currency: j.pay_currency, pay_per: j.pay_per })}.`
}
export const FIT_NAME: Record<Fit, string> = { strong: 'Strong fit', good: 'Good fit', stretch: 'A stretch' }
export const STAGE_NAME: Record<Stage, string> = { saved: 'Saved', applied: 'Waiting', talking: 'Talking', interviewing: 'Interviewing', offer: 'Offer', accepted: 'Accepted', rejected: 'They said no', withdrawn: 'You pulled out', closed: 'Posting closed', skipped: 'Skipped' }
export const atTime = (m: Pick<Meeting, 'starts' | 'not_confirmed'>): string => `${m.not_confirmed ? 'maybe ' : ''}${clock(m.starts)}`
export const without = (text: string, company: string | null): string => { if (!company || !text.toLowerCase().startsWith(company.toLowerCase())) return text; const rest = text.slice(company.length).replace(/^[\s,:]+/, ''); return rest === '' ? text : rest[0]!.toUpperCase() + rest.slice(1) }
export const go = (to: string): void => { location.hash = to }
export const lower = (day: string): string => day.replace(/^(To|Yes)/, m => m.toLowerCase())

const asked = (hash: string): number[] => [...new Set((new URLSearchParams(hash.split('?')[1] ?? '').get('ask') ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0))]
/** The questions a link asks for, or null when this is the whole of Today. Drafted replies stay on Today, where their own card is. */
export const sentTo = (s: State, hash: string): number[] | null => { const ids = asked(hash).filter(id => s.asks.find(a => a.id === id)?.kind !== 'reply'); return ids.length ? ids : null }

export function showing(ids: number[], done: number[], most: number): { shown: number[], waiting: number } {
  let open = 0
  const shown = ids.filter(id => done.includes(id) || open++ < most)
  return { shown, waiting: ids.length - shown.length }
}
