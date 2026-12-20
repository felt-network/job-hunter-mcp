import { Refusal, type Hunt, type Job } from './hunt.ts'
import type { Rules } from './rules.ts'
import { addDays, DAY_KEYS, localDate, weekday } from './time.ts'

export type Contact = { date: string, company: string, role: string, what: 'Applied' | 'Interview', how: string, url: string | null, confirmed: boolean, new_to_them: boolean, hourly: boolean, job_id: number }
const DAY = /^\d{4}-\d\d-\d\d$/
export type Week = { from: string, to: string }
export function claimWeek(c: NonNullable<Rules['claiming']>, today: string): Week {
  const start = addDays(today, -((weekday(today) - DAY_KEYS.indexOf(c.week_starts) + 7) % 7)), to = addDays(start, 6)
  return to === today && DAY_KEYS[weekday(today)] === c.files_on ? { from: start, to } : { from: addDays(start, -7), to: addDays(start, -1) }
}
export function claimToday(hunt: Hunt): Week & { contacts: number } | null {
  const c = hunt.rules().claiming, today = hunt.today()
  if (!c || DAY_KEYS[weekday(today)] !== c.files_on) return null
  const w = claimWeek(c, today)
  return { ...w, contacts: contacts(hunt, w.from, w.to).length }
}

export function contacts(hunt: Hunt, from: string, to: string): Contact[] {
  for (const d of [from, to]) if (!DAY.test(d) || Number.isNaN(Date.parse(d))) throw new Refusal(`"${d}" isn't a day. Give days as 2026-03-01.`)
  if (to < from) throw new Refusal('The last day is before the first one.')
  const zone = hunt.rules().time_zone, jobs = hunt.allJobs(), out: Contact[] = [], firsts = new Map<string, string>()
  const sent = (j: Job) => hunt.jobEvents(j.id).filter(e => e.kind === 'applied').map(e => localDate(new Date(e.at), zone))
  const applied = new Map(jobs.map(j => [j.id, sent(j)]))
  for (const j of jobs) for (const d of applied.get(j.id)!) if (!firsts.has(j.company_key) || d < firsts.get(j.company_key)!) firsts.set(j.company_key, d)
  const within = (d: string) => d >= from && d <= to
  for (const j of jobs) {
    const events = hunt.jobEvents(j.id), base = { company: j.company, role: j.role, url: j.url, hourly: j.pay_per === 'hour', job_id: j.id, new_to_them: firsts.get(j.company_key) === undefined || firsts.get(j.company_key)! >= from }
    const day = applied.get(j.id)!.find(within)
    if (day) out.push({ ...base, date: day, what: 'Applied', how: j.url ? 'Online application' : 'Application', confirmed: events.some(e => e.kind === 'receipt') })
    const met = hunt.jobMeetings(j.id).filter(m => m.state === 'done').map(m => ({ day: localDate(new Date(m.starts), zone), who: m.with_whom }))
    const talks = [...met, ...events.filter(e => e.kind === 'interviewed').map(e => ({ day: localDate(new Date(e.at), zone), who: e.person })).filter(e => !met.some(m => m.day === e.day))]
    for (const t of talks.filter((x, i) => within(x.day) && talks.findIndex(y => y.day === x.day) === i)) out.push({ ...base, date: t.day, what: 'Interview', how: t.who ? `Interview with ${t.who}` : 'Interview', confirmed: true })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.company.localeCompare(b.company))
}

export function easiest(all: Contact[], n: number): Contact[] {
  const score = (c: Contact) => Number(c.new_to_them) * 8 + Number(c.confirmed) * 4 + Number(c.url !== null) + Number(!c.hourly)
  const ranked = [...all].sort((a, b) => score(b) - score(a) || a.date.localeCompare(b.date)), out: Contact[] = [], at = (k: 'date' | 'company', c: Contact) => out.filter(o => o[k] === c[k]).length
  while (out.length < n && ranked.length) {
    const top = score(ranked[0]!), tied = ranked.filter(c => score(c) === top), next = tied.reduce((best, c) => (at('company', c) * 100 + at('date', c) < at('company', best) * 100 + at('date', best) ? c : best))
    out.push(next); ranked.splice(ranked.indexOf(next), 1)
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

const line = (c: Contact): string => `${c.date}, ${c.company}, ${c.role}. ${c.how}${c.url ? `, ${c.url}` : ''}${[c.confirmed ? '' : 'nothing shows it arrived', c.new_to_them ? '' : 'not their first time at this company', c.hourly ? 'paid by the hour' : ''].filter(Boolean).map(s => ` (${s})`).join('')}`
export function contactsText(hunt: Hunt, from: string, to: string): string {
  const all = contacts(hunt, from, to), pick = easiest(all, 12), c = hunt.rules().claiming
  if (!all.length) return `NOTHING IS LOGGED from ${from} to ${to}: no application and no interview. If they did apply somewhere, log_event it with the day it happened. Never write down a contact that didn't happen.`
  return [`THEIR JOB CONTACTS, ${from} to ${to}: ${all.length} in all${pick.length < all.length ? `. These ${pick.length} are the safest to give: a first application to that company, confirmed by it, spread over the days` : ''}:\n${pick.map(x => `- ${line(x)}`).join('\n')}`,
    c ? `${c.place.toUpperCase()} ASKS FOR ${c.contacts ?? 'A NUMBER NOBODY HAS SAVED'}${c.contacts === null ? '' : ' A WEEK'}. Give them that many to copy and two spare, first those with nothing in brackets after them: some states only count employers they had never contacted. Don't tell them it's enough: what counts is the state's to say${c.page ? `, at ${c.page}` : ''}.` : 'If this is for an unemployment claim, ask which state pays it and which day they file. Look up on the state\'s own site which days its week runs and how many contacts it asks for, and save both with rules, claiming. Then ask for that week\'s contacts again: a week counted from the wrong day leaves some out.',
    'THE CLAIM IS THEIRS TO FILE AND SIGN. Never file it, and never answer its questions about work, pay, self-employment or being able to work. If one is unclear to them, the state\'s own phone line is who to ask, before they send it.'].join('\n\n')
}
