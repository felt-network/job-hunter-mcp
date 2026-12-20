import { forCalendar } from '../notes.ts'
import { whereLine } from '../text.ts'
import ICAL from 'ical.js'
import type { Busy, Meeting } from '../hunt.ts'
import { onCalendar } from './link.ts'

const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d+/, '')
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

function foldLine(line: string): string {
  const out: string[] = []
  let cur = '', size = 0
  for (const ch of line) {
    const n = Buffer.byteLength(ch)
    if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0 }
    cur += ch; size += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

export const meetingText = (m: Meeting): string => [whereLine(m), m.with_whom ? `With ${m.with_whom}` : null, m.prep && forCalendar(m.prep)].filter(Boolean).join('\n\n')

export function eventLines(m: Meeting, sequence: number): string[] {
  const text = meetingText(m)
  return [
    'BEGIN:VEVENT', `UID:${m.uid}`, `DTSTAMP:${stamp(m.made_at)}`, `SEQUENCE:${sequence}`, `DTSTART:${stamp(m.starts)}`, `DTEND:${stamp(m.ends)}`, `SUMMARY:${esc(onCalendar(m))}`,
    ...(text ? [`DESCRIPTION:${esc(text)}`] : []), ...(m.link ? [`LOCATION:${esc(m.link)}`, ...(/^https?:\/\//.test(m.link) ? [`URL:${m.link}`] : [])] : []),
    `STATUS:${m.state === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    ...(JSON.parse(m.alerts) as number[]).flatMap(min => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(onCalendar(m))}`, `TRIGGER:-PT${min}M`, 'END:VALARM']),
    'END:VEVENT',
  ]
}

export function calendarFile(meetings: Meeting[], name: string, sequence = 0): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//job-hunter-mcp//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M',
    ...meetings.flatMap(m => eventLines(m, sequence)), 'END:VCALENDAR', '',
  ].map(foldLine).join('\r\n')
}

const MOST = 2000

export function readEvents(text: string, from: Date, to: Date): Omit<Busy, 'cal'>[] {
  const cal = new ICAL.Component(ICAL.parse(text)), out: Omit<Busy, 'cal'>[] = []
  for (const z of cal.getAllSubcomponents('vtimezone')) {
    const tzid = z.getFirstPropertyValue('tzid')
    if (typeof tzid === 'string' && !ICAL.TimezoneService.has(tzid)) ICAL.TimezoneService.register(new ICAL.Timezone(z), tzid)
  }
  const events = cal.getAllSubcomponents('vevent')
  const busy = (v: ICAL.Component) => v.getFirstPropertyValue('status') !== 'CANCELLED' && v.getFirstPropertyValue('transp') !== 'TRANSPARENT'
  const put = (uid: string, title: string, s: ICAL.Time, e: ICAL.Time) => {
    const starts = s.toJSDate(), ends = e.toJSDate()
    if (ends <= from || starts >= to) return
    out.push({ uid, title, starts: starts.toISOString(), ends: ends.toISOString(), all_day: Number(s.isDate) })
  }
  const exceptions = events.filter(v => v.hasProperty('recurrence-id'))
  for (const v of events) {
    if (v.hasProperty('recurrence-id') || !v.hasProperty('dtstart')) continue
    const ev = new ICAL.Event(v, { exceptions: exceptions.filter(x => x.getFirstPropertyValue('uid') === v.getFirstPropertyValue('uid')) })
    if (!ev.isRecurring()) { if (busy(v)) put(ev.uid, ev.summary ?? 'Busy', ev.startDate, ev.endDate); continue }
    const walk = ev.iterator()
    let next = walk.next()
    for (let i = 0; next && i < MOST * 10; i++, next = walk.next()) {
      if (next.toJSDate() >= to) break
      const d = ev.getOccurrenceDetails(next)
      if (busy(d.item.component)) put(ev.uid, d.item.summary ?? 'Busy', d.startDate, d.endDate)
    }
  }
  const parents = new Set(events.filter(v => !v.hasProperty('recurrence-id')).map(v => v.getFirstPropertyValue('uid')))
  for (const v of exceptions) if (!parents.has(v.getFirstPropertyValue('uid')) && busy(v)) { const ev = new ICAL.Event(v); put(ev.uid, ev.summary ?? 'Busy', ev.startDate, ev.endDate) }
  return out
}

export function readOne(text: string): { uid: string, starts: string, ends: string } | null {
  const v = new ICAL.Component(ICAL.parse(text)).getFirstSubcomponent('vevent')
  if (!v) return null
  for (const z of new ICAL.Component(ICAL.parse(text)).getAllSubcomponents('vtimezone')) {
    const tzid = z.getFirstPropertyValue('tzid')
    if (typeof tzid === 'string' && !ICAL.TimezoneService.has(tzid)) ICAL.TimezoneService.register(new ICAL.Timezone(z), tzid)
  }
  const ev = new ICAL.Event(v)
  return { uid: ev.uid, starts: ev.startDate.toJSDate().toISOString(), ends: ev.endDate.toJSDate().toISOString() }
}
