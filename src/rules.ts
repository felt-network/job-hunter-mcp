import { z } from 'zod'
import { DAY_KEYS, isZone } from './time.ts'

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'a time like 10:00')
const zone = z.string().refine(isZone, 'Use a time zone name like America/Denver')

const also = z.object({ from: clock, until: clock }).nullable().optional()
const open = z.object({ from: clock, until: clock, also }).nullable()
const hours = z.object({ sun: open, mon: open, tue: open, wed: open, thu: open, fri: open, sat: open })
const part = z.object({ from: clock.optional(), until: clock.optional(), also }).nullable().optional()
const someHours = z.object({ sun: part, mon: part, tue: part, wed: part, thu: part, fri: part, sat: part })

export const rulesShape = {
  name: z.string().describe('What to call the person'),
  time_zone: zone.describe('The person\'s time zone, like America/Denver'),
  hours: hours.describe('When they can do interviews each day, in their time zone: { wed: { from: "13:00", until: "15:30" } }. null means none that day. A day can have two stretches, like a lunch break and after work: { from: "15:30", until: "18:00", also: { from: "11:30", until: "12:00" } }. also: null takes the second away. Give only the days that change. If they want a day kept light or an afternoon free, shorten it here, because a note isn\'t enforced. Write only what they said: for "before 11" give until and leave from out, and then ask how early'),
  days_off: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-25')).describe('Dates with no interviews: holidays, travel, appointments that take the day'),
  start_on: z.union([z.literal(15), z.literal(30), z.literal(60)]).describe('Interviews start on these minute marks: 30 means :00 or :30'),
  gap_minutes: z.number().int().min(0).max(240).describe('Empty minutes kept before and after every interview'),
  alerts: z.array(z.number().int().min(0).max(10080)).max(5).describe('Calendar pop-ups, in minutes before the start'),
  early_start: z.boolean().describe('When an interview starts at :15 or :45, their calendar shows it from the :00 or :30 before, with the real start in the title, so they arrive early'),
  pay_floor: z.number().int().min(0).nullable().describe('Lowest yearly pay worth applying for, or null for no floor. Only checked against yearly pay'),
  hourly_floor: z.number().min(0).nullable().describe('Lowest hourly pay worth applying for, or null for no floor. Only checked against hourly pay, so someone paid by the hour who would also take a salary needs both'),
  per_company: z.number().int().min(1).max(50).describe('Most applications to one company in company_days'),
  company_days: z.number().int().min(1).max(3650),
  titles: z.array(z.string()).describe('Titles to look for, best first'),
  skip_words: z.array(z.string()).describe('A posting whose title has one of these is left out'),
  places: z.array(z.string()).describe('Where they can work, as words found in a posting\'s location: "United States", "Utah". A country beside a state or city means remote in the country, in person only in the state or city'),
  remote: z.enum(['only', 'prefer', 'any']).describe('only: remote postings only. prefer: remote first. any: no preference'),
  needs_sponsor: z.enum(['transfer', 'new']).nullable().describe('Only when they need an employer to sponsor their work visa. transfer: they hold one now, like an H-1B, and a new employer has to take it over. new: it would be their first. null when they don\'t need one. Jobs whose posting refuses are then left out'),
  never: z.array(z.string()).describe('Companies never to apply to'),
  agent_applies: z.enum(['asks', 'itself', 'never']).describe('asks: you send each application after their yes. itself: you send them without asking. never: the person sends them all, and you find, check and prepare. Use never if you have no browser to fill in forms with'),
  agent_replies: z.enum(['asks', 'itself', 'never']).describe('asks: you send each reply after they approve the words. itself: you answer people without asking. never: you write, the person sends. Use never if you can\'t send email or texts as them'),
  agent_books: z.enum(['asks', 'itself']).describe('Whether the agent may book interviews itself or asks first'),
  claiming: z.object({
    place: z.string().min(1).describe('The state or country that pays it, like "Utah"'), week_starts: z.enum(DAY_KEYS).describe('The first day of its claim week, from its own site'), files_on: z.enum(DAY_KEYS).describe('The day they file'),
    contacts: z.number().int().min(0).max(50).nullable().describe('How many job contacts a week it asks for, from its own site'), page: z.string().url().nullable().describe('Its page about what counts'),
  }).nullable().describe('Only when they tell you they\'re collecting unemployment. Ask which state and which day they file, and look the rest up on the state\'s own site, never from memory: a wrong week loses them contacts. Never mention it to an employer or put it on a form. null when they stop'),
  notes: z.array(z.string()).describe('Anything else the person has asked for, in their own words'),
}

export const rulesSchema = z.object(rulesShape)
export type Rules = z.infer<typeof rulesSchema>
export const floorFor = (r: Pick<Rules, 'pay_floor' | 'hourly_floor'>, per: string | null | undefined): number | null => (per === 'hour' ? r.hourly_floor : r.pay_floor)
export const changeShape = { ...rulesSchema.partial().shape, hours: someHours.optional().describe(rulesShape.hours.description!) }
export const changeSchema = z.object(changeShape)
export type RulesChange = z.infer<typeof changeSchema>

export const sameHours = (days: number[], from: string, until: string): Rules['hours'] => Object.fromEntries(DAY_KEYS.map((k, i) => [k, days.includes(i) ? { from, until } : null])) as Rules['hours']

export const firstRules = (timeZone: string): Rules => ({
  name: '', time_zone: timeZone, hours: sameHours([1, 2, 3, 4, 5], '09:00', '17:00'), days_off: [], start_on: 30, gap_minutes: 15, alerts: [30, 10], early_start: false,
  pay_floor: null, hourly_floor: null, per_company: 3, company_days: 180, titles: [], skip_words: [], places: [], remote: 'any', needs_sponsor: null, never: [],
  agent_applies: 'asks', agent_replies: 'asks', agent_books: 'asks', claiming: null, notes: [],
})

const dollars = (n: number): string => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0 })}`
/** What these rules let in that the older ones kept out, in plain words. Empty when nothing got looser. */
export function looser(was: Rules, now: Rules): string[] {
  const added = (a: string[], b: string[]): string[] => (a.length === 0 ? [] : b.filter(x => !a.includes(x))), quoted = (l: string[]): string => l.map(x => `"${x}"`).join(', ')
  const floor = (a: number | null, b: number | null, per: string): string[] => (a === null || (b !== null && b >= a) ? [] : [b === null ? `there is no lowest ${per} pay any more. It was ${dollars(a)}` : `the lowest ${per} pay went from ${dollars(a)} to ${dollars(b)}`])
  const some = (l: string[], say: (q: string) => string): string[] => (l.length ? [say(quoted(l))] : [])
  return [
    ...floor(was.pay_floor, now.pay_floor, 'yearly'), ...floor(was.hourly_floor, now.hourly_floor, 'hourly'),
    ...(was.titles.length && !now.titles.length ? ['any title will do now'] : some(added(was.titles, now.titles), q => `new titles to look for: ${q}`)),
    ...some(was.skip_words.filter(w => !now.skip_words.includes(w)), q => `a title with ${q} in it is fine now`),
    ...(was.places.length && !now.places.length ? ['anywhere will do now'] : some(added(was.places, now.places), q => `new places: ${q}`)),
    ...(was.remote === 'only' && now.remote !== 'only' ? ['it no longer has to be remote'] : []),
    ...(was.needs_sponsor !== null && now.needs_sponsor === null ? ['they don\'t need a visa sponsored any more'] : []),
    ...some(was.never.filter(w => !now.never.includes(w)), q => `these companies are fine now: ${q}`),
  ]
}
