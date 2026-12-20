import type { Fit, Hunt, HuntEvent, Job } from './hunt.ts'
import { ageOf, fold, OLD_AFTER, titleAt } from './text.ts'
import { addDays, localDate, weekday } from './time.ts'

export type Outcome = { job: Job, sent: string, heard: string | null, forward: string | null, interview: string | null, offer: string | null, end: string | null, guessed: boolean }
export type Rate = { label: string, n: number, hits: number, rate: number, low: number, high: number, call: 'better' | 'worse' | 'ahead' | 'behind' | 'same' | 'few', more: number | null }
export type Curve = { points: { day: number, share: number }[], half: number | null, three_quarters: number | null, most: number | null, replies: number, sent: number, reach: number }

const FIT_NAME: Record<Fit, string> = { strong: 'Strong fit', good: 'Good fit', stretch: 'A stretch' }
const HEARD = new Set(['reply', 'rejected', 'booked', 'interviewed', 'offer', 'accepted'])
const FORWARD = new Set(['reply', 'booked', 'interviewed', 'offer', 'accepted'])
const MEET = new Set(['booked', 'interviewed'])
const STOPPED = new Set(['withdrawn', 'closed', 'skipped'])
const DAY = 86_400_000

export function outcomes(hunt: Hunt): Outcome[] {
  const by = new Map<number, HuntEvent[]>()
  for (const e of hunt.allEvents()) { const l = by.get(e.job_id!); if (l) l.push(e); else by.set(e.job_id!, [e]) }
  const out: Outcome[] = []
  for (const job of hunt.allJobs()) {
    if (job.applied_at === null) continue
    const after = (by.get(job.id) ?? []).filter(e => e.at >= job.applied_at!)
    const first = (kinds: Set<string>) => after.find(e => kinds.has(e.kind))?.at ?? null
    out.push({ job, sent: job.applied_at, heard: first(HEARD), forward: first(FORWARD), interview: first(MEET), offer: first(new Set(['offer', 'accepted'])), end: first(STOPPED), guessed: after.find(e => HEARD.has(e.kind) || STOPPED.has(e.kind))?.who === 'import' })
  }
  return out
}

const SHOWN = 1.96, JUDGED = 2.576

export function wilson(hits: number, n: number, z = SHOWN): [number, number] {
  if (n === 0) return [0, 1]
  const p = hits / n, d = 1 + z * z / n
  const mid = (p + z * z / (2 * n)) / d, half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
  return [Math.max(0, mid - half), Math.min(1, mid + half)]
}

export function toSettle(hits: number, n: number, base: number): number | null {
  for (let more = 5; more <= 500; more += 5) if (wilson(hits / n * (n + more), n + more, JUDGED)[0] > base) return more
  return null
}

const AT_RISK = 20

export function replyCurve(rows: Outcome[], now: Date): Curve {
  const times = rows.filter(o => !o.guessed).map((o) => {
    const stop = o.heard ?? o.end ?? now.toISOString()
    return { day: Math.max(0, (new Date(stop).getTime() - new Date(o.sent).getTime()) / DAY), heard: o.heard !== null }
  }).sort((a, b) => a.day - b.day)
  const points = [{ day: 0, share: 0 }]
  let quiet = 1, left = times.length
  for (let i = 0; i < times.length;) {
    const day = Math.floor(times[i]!.day)
    let heard = 0, gone = 0
    while (i < times.length && Math.floor(times[i]!.day) === day) { if (times[i]!.heard) heard++; gone++; i++ }
    if (left < AT_RISK) break
    if (heard > 0) { quiet *= 1 - heard / left; points.push({ day: day + 1, share: 1 - quiet }) }
    left -= gone
  }
  const replies = times.filter(t => t.heard).length, reach = points.at(-1)!.share
  const when = (part: number) => (replies < 10 ? null : points.find(p => p.share >= reach * part - 1e-9)!.day)
  return { points, half: when(0.5), three_quarters: when(0.75), most: when(0.9), replies, sent: times.length, reach }
}

export const windowFor = (c: Curve): number => Math.min(30, Math.max(14, c.three_quarters ?? 14))
const FEW = 20

const payBand = (j: Job): string | null => {
  const top = j.pay_max
  if (top === null) return 'No pay posted'
  if (j.pay_per === 'hour') { const from = Math.floor(top / 10) * 10; return from >= 100 ? 'Tops out at 100 or more an hour' : `Tops out at ${from}-${from + 10} an hour` }
  const step = 50_000, low = Math.floor(top / step) * step
  return low >= 250_000 ? 'Tops out at 250K or more' : `Tops out at ${low / 1000}-${(low + step) / 1000}K`
}

const AGES = ['Posted under a week before', 'Posted 1 to 4 weeks before', 'Posted 1 to 2 months before', 'Posted over 2 months before']
const postingAge = (j: Job): string | null => {
  if (j.posted === null || j.applied_at === null) return null
  const { days } = ageOf(j.posted, j.applied_at)
  return AGES[days < 7 ? 0 : days < 28 ? 1 : days < OLD_AFTER ? 2 : 3]!
}

const titleGroup = (role: string, titles: string[]): string => titles[titleAt(role, titles)] ?? 'Other titles'

export function ratesBy(rows: Outcome[], now: Date, titles: string[], window: number, measure: 'heard' | 'forward' = 'forward'): { window: number, old: number, overall: Rate, groups: { by: string, rates: Rate[] }[] } {
  const old = rows.filter(o => now.getTime() - new Date(o.sent).getTime() >= window * DAY)
  const hit = (o: Outcome) => { const at = o[measure]; return at !== null && new Date(at).getTime() - new Date(o.sent).getTime() <= window * DAY }
  const rate = (label: string, list: Outcome[], base?: number): Rate => {
    const hits = list.filter(hit).length, [low, high] = wilson(hits, list.length), [sureLow, sureHigh] = wilson(hits, list.length, JUDGED)
    const call = list.length < FEW || base === undefined ? 'few' : sureLow > base ? 'better' : sureHigh < base ? 'worse' : low > base ? 'ahead' : high < base ? 'behind' : 'same'
    return { label, n: list.length, hits, rate: list.length ? hits / list.length : 0, low, high, call, more: call === 'ahead' ? toSettle(hits, list.length, base!) : null }
  }
  const overall = rate('All applications', old), base = overall.rate
  const group = (by: string, of: (j: Job) => string | null, order?: string[]) => {
    const sets = new Map<string, Outcome[]>()
    for (const o of old) { const k = of(o.job); if (k === null) continue; const l = sets.get(k); if (l) l.push(o); else sets.set(k, [o]) }
    const all = [...sets].map(([label, list]) => rate(label, list, base)).sort((a, b) => b.n - a.n)
    const rates = order ? all.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label)) : all.slice(0, 8).sort((a, b) => Number(a.call === 'few') - Number(b.call === 'few') || b.rate - a.rate)
    return { by, rates }
  }
  const groups = [
    ...(titles.length ? [group('Title', j => titleGroup(j.role, titles))] : []),
    group('Where you found it', j => j.source),
    group('Pay', payBand),
    group('How old the posting was when you applied', postingAge, AGES),
    group('Your agent\'s own judgment', j => (j.fit === null ? null : FIT_NAME[j.fit]), Object.values(FIT_NAME)),
    group('Remote', j => (j.remote === null ? null : j.remote ? 'Remote' : 'Not remote')),
  ].filter(g => g.rates.length > 1)
  return { window, old: old.length, overall: { ...overall, call: old.length < FEW ? 'few' : 'same' }, groups }
}

export const quietBefore = (now: Date, quietAfter: number): string => new Date(now.getTime() - quietAfter * DAY).toISOString()

export function flow(rows: Outcome[], cutoff: string, upcoming: Set<number>): { nodes: { id: string, label: string, n: number, col: number }[], links: { from: string, to: string, n: number }[] } {
  const links = new Map<string, number>()
  const add = (from: string, to: string) => links.set(`${from}|${to}`, (links.get(`${from}|${to}`) ?? 0) + 1)
  for (const o of rows) {
    const s = o.job.stage, quiet = o.job.last_at < cutoff && !upcoming.has(o.job.id)
    const end = s === 'rejected' ? 'no' : s === 'withdrawn' || s === 'closed' || s === 'skipped' ? 'stopped' : s === 'accepted' ? 'accepted' : null
    if (o.forward === null) { add('sent', end ?? (quiet ? 'quiet' : 'waiting')); continue }
    add('sent', 'talking')
    if (o.interview === null && o.offer === null) { add('talking', end ?? (quiet ? 'quiet' : 'open')); continue }
    add('talking', 'interview')
    if (o.offer === null) { add('interview', end ?? (quiet ? 'quiet' : 'open')); continue }
    add('interview', 'offer')
    add('offer', end ?? 'open')
  }
  const LABEL: Record<string, [string, number]> = {
    sent: ['Applied', 0], talking: ['A person wrote back', 1], interview: ['Reached an interview', 2], offer: ['Got an offer', 3],
    accepted: ['Accepted', 4], open: ['Still going', 4], waiting: ['Waiting', 4], no: ['They said no', 4], stopped: ['Stopped', 4], quiet: ['Gone quiet', 4],
  }
  const list = [...links].map(([k, n]) => { const [from, to] = k.split('|') as [string, string]; return { from, to, n } })
  const size = (id: string) => (id === 'sent' ? rows.length : list.filter(l => l.to === id).reduce((a, l) => a + l.n, 0))
  return { nodes: Object.keys(LABEL).filter(id => size(id) > 0).map(id => ({ id, label: LABEL[id]![0], n: size(id), col: LABEL[id]![1] })), links: list }
}

export type Week = { week: string, sent: number, heard: number, forward: number, meetings: number }

export function weeks(hunt: Hunt, rows: Outcome[], count: number): Week[] {
  const zone = hunt.rules().time_zone
  const monday = (iso: string) => { const d = localDate(new Date(iso), zone); return addDays(d, -((weekday(d) + 6) % 7)) }
  const now = monday(hunt.now().toISOString())
  const firstSent = rows.length ? monday(rows.reduce((a, o) => (o.sent < a ? o.sent : a), rows[0]!.sent)) : now
  const out: Week[] = []
  for (let w = now; w >= firstSent && out.length < count; w = addDays(w, -7)) out.unshift({ week: w, sent: 0, heard: 0, forward: 0, meetings: 0 })
  const at = new Map(out.map(w => [w.week, w]))
  const bump = (iso: string | null, k: 'sent' | 'heard' | 'forward') => { if (iso) { const w = at.get(monday(iso)); if (w) w[k]++ } }
  for (const o of rows) { bump(o.sent, 'sent'); bump(o.heard, 'heard'); bump(o.forward, 'forward') }
  const met = (iso: string) => { const w = at.get(monday(iso)); if (w) w.meetings++ }
  for (const e of hunt.allEvents()) if (e.kind === 'interviewed') met(e.at)
  for (const m of hunt.meetings('2000-01-01T00:00:00.000Z', '2100-01-01T00:00:00.000Z')) if (m.state === 'booked') met(m.starts)
  return out
}

export type Talk = { job_id: number, company: string, role: string, at: string, times: number, said: string, asked: string | null, end: 'offer' | 'no' | 'stopped' | 'quiet' | 'open', days: number | null }

export function talks(hunt: Hunt, cutoff: string): Talk[] {
  const by = new Map<number, HuntEvent[]>(), coming = hunt.upcomingJobs()
  for (const e of hunt.allEvents()) if (e.kind === 'interviewed') { const l = by.get(e.job_id!); if (l) l.push(e); else by.set(e.job_id!, [e]) }
  return [...by].map(([id, events]): Talk => {
    const job = hunt.job(id), last = events.reduce((a, e) => (e.at > a.at ? e : a)), s = job.stage
    const end = s === 'offer' || s === 'accepted' ? 'offer' : s === 'rejected' ? 'no' : s === 'withdrawn' || s === 'closed' || s === 'skipped' ? 'stopped' : job.last_at < cutoff && !coming.has(id) ? 'quiet' : 'open'
    const no = end === 'no' ? hunt.jobEvents(id).findLast(e => e.kind === 'rejected')?.at ?? null : null
    const asked = hunt.jobMeetings(id).flatMap(m => (m.asked ? [m.asked] : [])).join('\n')
    return { job_id: id, company: job.company, role: job.role, at: last.at, times: events.length, said: last.text.split('\nThey asked:')[0]!, asked: asked || null, end, days: no === null ? null : Math.max(0, Math.round((Date.parse(no) - Date.parse(last.at)) / DAY)) }
  }).sort((a, b) => b.at.localeCompare(a.at))
}
export const finished = (all: Talk[]): Talk[] => all.filter(t => t.end !== 'open')
export const ENOUGH_TALKS = 5
/** How many people employers talk to for each one they hire, and how many of every hundred get past a first call. Ashby, January 2025 to March 2026: 9.5 for customer support, 17.9 for engineering, 19.5 for data. */
export const USUAL = { fewest: 9, most: 20, engineering: 18, past_first: 35, long: 15, source: 'https://www.ashbyhq.com/talent-trends-report/reports/2023-recruiter-productivity-trends-report' }
export function endsAt(all: Talk[]): { no: number, first: number, where: 'first' | 'later' | null } {
  const no = all.filter(t => t.end === 'no'), first = no.filter(t => t.times === 1).length
  return { no: no.length, first, where: no.length < 4 ? null : first / no.length >= 0.6 ? 'first' : first / no.length <= 0.4 ? 'later' : null }
}

export const QUIET_DEFAULT = 30

export function insights(hunt: Hunt) {
  const rows = outcomes(hunt), now = hunt.now(), curve = replyCurve(rows, now), quietAfter = curve.most ?? QUIET_DEFAULT, met = new Set(hunt.allEvents().filter(e => e.kind === 'interviewed').map(e => e.job_id))
  return {
    sent: rows.length, heard: rows.filter(o => o.heard).length, forward: rows.filter(o => o.forward).length, interviews: rows.filter(o => o.interview).length, met: rows.filter(o => met.has(o.job.id)).length, offers: rows.filter(o => o.offer).length,
    curve, quiet_after: quietAfter, quiet_is_measured: curve.most !== null,
    rates: ratesBy(rows, now, hunt.rules().titles, windowFor(curve)), flow: flow(rows, quietBefore(now, quietAfter), hunt.upcomingJobs()), weeks: weeks(hunt, rows, 16), talks: talks(hunt, quietBefore(now, quietAfter)),
    first_sent: rows.length ? rows.reduce((a, o) => (o.sent < a ? o.sent : a), rows[0]!.sent) : null,
  }
}
export type Insights = ReturnType<typeof insights>

const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`

function talksText(all: Talk[]): string[] {
  if (all.length === 0) return []
  const out: string[] = [], over = finished(all), n = (e: Talk['end']) => over.filter(t => t.end === e).length, blank = all.filter(t => t.asked === null)
  out.push(`After talking to someone: ${all.length} ${all.length === 1 ? 'company' : 'companies'}, ${over.length} finished: ${n('no')} said no, ${n('quiet')} went quiet, the person stopped ${n('stopped')}, ${n('offer')} made an offer.${over.length < ENOUGH_TALKS || n('offer') > 0 ? '' : over.length < USUAL.long ? ` No offer yet is common at this point: employers talk to ${USUAL.fewest} to ${USUAL.most} people for each one they hire, about ${USUAL.engineering} for engineers. Don't tell them their interviews are the problem.` : ' That is more talks than most people need for an offer, so the interviews look like the part to work on now.'}`)
  const at = endsAt(all)
  if (at.where) out.push(`  ${at.first} of the ${at.no} noes came after a single talk, so ${at.where === 'first' ? `the first call is the one to practice with them. That is usual: about ${USUAL.past_first} in 100 people get past one` : 'the later rounds are the ones to practice with them'}. This counts the talks logged, so log every round as its own interviewed.`)
  if (blank.length) out.push(`  Nothing is saved about what these asked: ${blank.slice(0, 8).map(t => `#${t.job_id} ${t.company}`).join(', ')}. Ask the person about the latest one while they still remember it. Save it with log_event, kind note, asked.`)
  return out
}

export function insightsText(i: Insights): string {
  if (i.sent === 0) return ['Nothing has been applied to yet, so there are no reply rates to measure.', ...talksText(i.talks)].join('\n')
  const out = [`${i.sent} applied. ${i.heard} heard back (${pct(i.heard / i.sent)}). A person moved ${i.forward} forward. ${i.interviews} reached an interview. ${i.offers} offers.`]
  out.push(i.curve.most === null
    ? `Reply timing: ${i.curve.replies === 1 ? '1 reply' : `${i.curve.replies} replies`} so far, too few to say when to stop waiting. Treating ${i.quiet_after} days as quiet until there are 10.`
    : `Reply timing: half of the replies come by day ${i.curve.half}, 9 in 10 by day ${i.curve.most}. After that, silence is the answer.`)
  out.push(...talksText(i.talks))
  const r = i.rates
  if (r.old < FEW) out.push(`What works: ${r.old === 0 ? 'no application is' : r.old === 1 ? '1 application is' : `${r.old} applications are`} ${r.window} days old. Comparing groups before there are ${FEW} would be guessing.`)
  else {
    out.push(`What works, counting only applications at least ${r.window} days old, and only a person moving it forward within ${r.window} days (all: ${r.overall.hits} of ${r.overall.n}, ${pct(r.overall.rate)}):`)
    for (const g of r.groups) {
      out.push(`  ${g.by}:`)
      for (const x of g.rates) out.push(`    ${x.label}: ${x.hits} of ${x.n} (${pct(x.rate)})${x.call === 'better' ? ', better than the rest and probably not luck' : x.call === 'worse' ? ', worse than the rest and probably not luck' : x.call === 'ahead' ? `, ahead, but it could be luck${x.more === null ? '' : `. If that holds, about ${x.more} more applications would settle it`}` : x.call === 'behind' ? ', behind, but it could be luck' : x.call === 'few' ? ', too few to judge' : ', no clear difference'}`)
    }
  }
  return out.join('\n')
}

export const titleWords = (t: string): string => fold(t)
