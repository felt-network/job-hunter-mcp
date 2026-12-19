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

export const sayWhen = (at: Date | string, zone: Zone): string => new Intl.DateTimeFormat('en-US', {
  timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
}).format(new Date(at)).replace(/\u202f/g, ' ')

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
