export type Zone = string

const clocks = new Map<Zone, Intl.DateTimeFormat>()
const clockIn = (zone: Zone): Intl.DateTimeFormat => {
  const made = clocks.get(zone) ?? new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
  clocks.set(zone, made)
  return made
}

const partsOf = (at: Date, zone: Zone): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const p of clockIn(zone).formatToParts(at)) if (p.type !== 'literal') out[p.type] = Number(p.value)
  return out
}

const offsetMs = (at: Date, zone: Zone): number => {
  const p = partsOf(at, zone)
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(at.getTime() / 1000) * 1000
}

export const isZone = (zone: string): boolean => {
  try { clockIn(zone); return true }
  catch { return false }
}

export function wallToUtc(date: string, time: string, zone: Zone): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const [h, mi] = time.split(':').map(Number) as [number, number]
  const wall = Date.UTC(y, m - 1, d, h, mi)
  const first = new Date(wall - offsetMs(new Date(wall), zone))
  return new Date(wall - offsetMs(first, zone))
}

export const localDate = (at: Date, zone: Zone): string => {
  const p = partsOf(at, zone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

export const localTime = (at: Date, zone: Zone): string => {
  const p = partsOf(at, zone)
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}

export const addDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export const weekday = (date: string): number => new Date(`${date}T12:00:00Z`).getUTCDay()

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
export type DayKey = typeof DAY_KEYS[number]
export type Stretch = { from: string, until: string }
export type DayHours = Stretch & { also?: Stretch | null | undefined } | null
export const stretches = (h: DayHours): Stretch[] => (h ? [{ from: h.from, until: h.until }, ...(h.also ? [h.also] : [])].sort((a, b) => a.from.localeCompare(b.from)) : [])
export const hoursOn = (r: { hours: Record<DayKey, DayHours>, days_off: string[] }, date: string): DayHours => (r.days_off.includes(date) ? null : r.hours[DAY_KEYS[weekday(date)]!])

const LOCAL = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})(?::\d{2})?$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

export function parseWhen(text: string, zone: Zone): Date {
  const value = text.trim()
  const local = LOCAL.exec(value)
  if (local) return wallToUtc(local[1]!, local[2]!.padStart(5, '0'), zone)
  if (DATE.test(value)) return wallToUtc(value, '00:00', zone)
  const at = new Date(value)
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value) || Number.isNaN(at.getTime())) {
    throw new Error(`"${text}" is not a time I can read. Write it as 2026-03-04T15:00 (the person's own time zone) or with an offset, 2026-03-04T15:00-07:00.`)
  }
  return at
}

export const sayWhen = (at: Date | string, zone: Zone): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).formatToParts(new Date(at)), part = (type: Intl.DateTimeFormatPartTypes): string => parts.find(p => p.type === type)!.value
  return `${part('weekday')}, ${part('month')} ${part('day')}, ${part('hour')}:${part('minute')} ${part('dayPeriod')} ${part('timeZoneName')}`
}

export const sayDay = (at: Date | string, zone: Zone): string => new Intl.DateTimeFormat('en-US', {
  timeZone: zone, weekday: 'short', month: 'short', day: 'numeric',
}).format(new Date(at))

export const daysBetween = (from: string, to: Date): number => (to.getTime() - new Date(from).getTime()) / 86_400_000

export type Span = { starts: string, ends: string }
export function sideBySide<T extends Span>(list: T[]): Map<T, { at: number, of: number }> {
  const out = new Map<T, { at: number, of: number }>(); let group: T[] = [], until = 0
  const close = () => { const of = Math.max(0, ...group.map(x => out.get(x)!.at + 1)); for (const x of group) out.get(x)!.of = of; group = [] }
  for (const x of [...list].sort((a, b) => Date.parse(a.starts) - Date.parse(b.starts) || Date.parse(b.ends) - Date.parse(a.ends))) {
    if (Date.parse(x.starts) >= until) close()
    const taken = new Set(group.filter(g => Date.parse(g.ends) > Date.parse(x.starts)).map(g => out.get(g)!.at)); let at = 0
    while (taken.has(at)) at++
    out.set(x, { at, of: 1 }); group.push(x); until = Math.max(until, Date.parse(x.ends))
  }
  close()
  return out
}

const ASKS_ZONE = /^((what|which) (is your )?(current |primary |home |local )?time ?zone( (are|do|will|would) you( currently)?( be)?( based| located| live| living| reside| residing| working| work)?( in| from)?( in this role)?)?|(your |current |home |local )*time ?zone( of residence)?)$/
export const asksZone = (folded: string): boolean => ASKS_ZONE.test(folded)
const offsetAt = (zone: string, at: Date): number => Math.round((Date.parse(`${at.toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T')}Z`) - at.getTime()) / 60_000)
/** "Mountain Time (UTC-7)": the name people use for it, and the offset forms list it under, which is the one without summer time. */
export function zoneSaid(zone: string, now: Date): { name: string, offset: string } {
  const year = now.getUTCFullYear(), m = Math.min(...[0, 6].map(x => offsetAt(zone, new Date(Date.UTC(year, x, 1))))), h = Math.floor(Math.abs(m) / 60), rest = Math.abs(m) % 60
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(now).find(p => p.type === 'timeZoneName')!.value
  return { name, offset: `UTC${m < 0 ? '-' : '+'}${h}${rest ? `:${String(rest).padStart(2, '0')}` : ''}` }
}
/** The box on a form that is this zone, by name first and by offset if no name fits. null if two could be. */
export function zoneBox(z: { name: string, offset: string }, boxes: string[]): string | null {
  const short = z.name.replace(/ Time$/, '').toLowerCase(), off = z.offset.slice(3), one = (xs: string[]) => (xs.length === 1 ? xs[0]! : null)
  const at = (b: string) => [...b.replace(/[\u2212\u2013]/g, '-').matchAll(/(?:utc|gmt) ?([+-]) ?0?(\d{1,2})(?::?(\d\d))?/gi)].some(m => `${m[1]}${m[2]}${m[3] && m[3] !== '00' ? `:${m[3]}` : ''}` === off)
  const named = boxes.filter(b => b.toLowerCase().includes(short))
  return one(named) ?? one((named.length ? named : boxes).filter(at))
}
