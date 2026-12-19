import { z } from 'zod'
import { isZone } from './time.ts'

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'a time like 10:00')
const zone = z.string().refine(isZone, 'a time zone name like America/Denver')

export const rulesShape = {
  name: z.string().describe('What to call the person'),
  time_zone: zone.describe('The person\'s time zone, like America/Denver'),
  meet_from: clock.describe('Earliest an interview may start, in their time zone, like 10:00'),
  meet_until: clock.describe('When interviews must be over, like 17:00'),
  meet_days: z.array(z.number().int().min(0).max(6)).min(1).describe('Days interviews may land on. 0 is Sunday, 6 is Saturday'),
  days_off: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a date like 2026-12-25')).describe('Dates with no interviews: holidays, travel, appointments that take the day'),
  start_on: z.union([z.literal(15), z.literal(30), z.literal(60)]).describe('Interviews start on these minute marks: 30 means :00 or :30'),
  gap_minutes: z.number().int().min(0).max(240).describe('Empty minutes kept before and after every interview'),
  alerts: z.array(z.number().int().min(0).max(10080)).max(5).describe('Calendar pop-ups, in minutes before the start'),
  pay_floor: z.number().int().min(0).nullable().describe('Lowest yearly pay worth applying for, or null for no floor'),
  per_company: z.number().int().min(1).max(50).describe('Most applications to one company in company_days'),
  company_days: z.number().int().min(1).max(3650),
  titles: z.array(z.string()).describe('Titles to look for, best first'),
  skip_words: z.array(z.string()).describe('A posting whose title has one of these is left out'),
  places: z.array(z.string()).describe('Where they can work, as words found in a posting\'s location: "United States", "Utah"'),
  remote: z.enum(['only', 'prefer', 'any']).describe('only: remote postings only. prefer: remote first. any: no preference'),
  never: z.array(z.string()).describe('Companies never to apply to'),
  agent_applies: z.enum(['asks', 'itself']).describe('Whether the agent may submit applications itself or asks about each one'),
  agent_replies: z.enum(['asks', 'itself']).describe('Whether the agent may answer people itself or asks first'),
  agent_books: z.enum(['asks', 'itself']).describe('Whether the agent may book interviews itself or asks first'),
  notes: z.array(z.string()).describe('Anything else the person has asked for, in their own words'),
}

export const rulesSchema = z.object(rulesShape)
export type Rules = z.infer<typeof rulesSchema>

export const firstRules = (timeZone: string): Rules => ({
  name: '', time_zone: timeZone, meet_from: '10:00', meet_until: '17:00', meet_days: [1, 2, 3, 4, 5], days_off: [], start_on: 30, gap_minutes: 15, alerts: [30, 10],
  pay_floor: null, per_company: 3, company_days: 180, titles: [], skip_words: [], places: [], remote: 'any', never: [],
  agent_applies: 'asks', agent_replies: 'asks', agent_books: 'asks', notes: [],
})
