import { forCalendar } from '../notes.ts'
import type { Meeting } from '../hunt.ts'
import { whereLine } from '../text.ts'

const ROOM = 5000

export const onCalendar = (m: Pick<Meeting, 'title' | 'not_confirmed'>): string => `${m.title}${m.not_confirmed ? ' (time not confirmed)' : ''}`
export function googleLink(m: Pick<Meeting, 'title' | 'not_confirmed' | 'starts' | 'ends' | 'link' | 'travel' | 'with_whom' | 'prep'>, notes = true): string {
  const day = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d+/, '')
  const text = [whereLine(m), m.with_whom ? `With ${m.with_whom}` : null, notes && m.prep ? forCalendar(m.prep) : null].filter(Boolean).join('\n\n')
  const url = (details: string) => `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: onCalendar(m), dates: `${day(m.starts)}/${day(m.ends)}`, ...(m.link ? { location: m.link } : {}), ...(details ? { details } : {}) })}`
  let kept = text
  while (url(kept).length > ROOM && kept.includes('\n')) kept = kept.slice(0, kept.lastIndexOf('\n'))
  return url(url(kept).length > ROOM ? '' : kept)
}
