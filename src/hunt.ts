import { Ear } from './ear.ts'
import { randomUUID } from 'node:crypto'
import { basicAnswer, zoneDoubt, type Told } from './basics.ts'
import { type Db, inTx } from './db.ts'
import { looser, firstRules, floorFor, rulesSchema, type Rules, type RulesChange } from './rules.ts'
import { sponsors } from './sponsor.ts'
import { landOf, US } from './land.ts'
import { shutsOut, stateOf } from './states.ts'
import { type Offer, offerOf } from './offer.ts'
import { postingOf, aboutThem, named, companyKey, fold, likeness, otherQuestion, postingKey, sameNumber, siteInName, sameSite, notTheirs, covers, droppedOwn, nowOwn, partOf, type Limit, limitsIn, jobLimitIn, goThere } from './text.ts'
import { addDays, DAY_KEYS, type DayKey, daysBetween, hoursOn, localDate, parseWhen, sayWhen, stretches, wallToUtc, weekday, sayDay, localTime } from './time.ts'

export const OPEN_STAGES = ['saved', 'applied', 'talking', 'interviewing', 'offer'] as const
export const DONE_STAGES = ['accepted', 'rejected', 'withdrawn', 'closed', 'skipped'] as const
export const STAGES = [...OPEN_STAGES, ...DONE_STAGES] as const
export type Stage = typeof STAGES[number]

export const EVENT_KINDS = ['applied', 'receipt', 'reply', 'answered', 'follow_up', 'interviewed', 'offer', 'accepted', 'rejected', 'withdrawn', 'closed', 'skipped', 'note'] as const
export type EventKind = typeof EVENT_KINDS[number]
export type AnyKind = EventKind | 'saved' | 'booked' | 'moved' | 'cancelled' | 'missed'

export const FITS = ['strong', 'good', 'stretch'] as const
const RESCHEDULE_OFFERS = 3, RESCHEDULE_DAYS = 21
export type Fit = typeof FITS[number]
export const fitFrom = (score: number): Fit => (score >= 85 ? 'strong' : score >= 70 ? 'good' : 'stretch')
export type Need = { ask: string, have: string | null, must: boolean, fresh?: boolean }
export const needsOf = (j: { needs: string | null }): Need[] => (j.needs === null ? [] : JSON.parse(j.needs) as Need[])
const holdsUp = (fit: Fit | null | undefined, needs: Need[]): void => {
  const gap = needs.filter(n => n.must && !n.have)
  if (fit === 'strong' && gap.length) throw new Refusal(`Strong means they have every must-have, and nothing is beside ${gap.map(n => `"${n.ask}"`).join(', ')}.`, 'Call it good or a stretch, or say what they have for it.')
}
const GOT_TO = `(case when exists (select 1 from events e where e.job_id = jobs.id and e.kind = 'interviewed') then 'talked' when exists (select 1 from events e where e.job_id = jobs.id and e.kind = 'reply') then 'wrote' else 'form' end)`
export type GotTo = 'talked' | 'wrote' | 'form'
export type No = { got_to: GotTo, said: string | null }
const ARRIVED = /thank|receiv|submitted|success|confirm|\bsent\b|\bapplied\b|complete|in touch|got (it|your)/i
const UNDONE = /\b(one|1) more (form|step|page|thing to)\b|\b(form|step|section|question)s? (still )?(left )?to (complete|finish|fill)\b|\bcomplete (the|this|your) (next|final|last|remaining|rest)\b|\b(not|never) (yet )?(been )?(submitted|completed?|sent|received)\b|\bincomplete\b|\berror (process|submitt)ing\b|\b(please )?try again\b|\bmissing (entry|required)\b/i
export const saysItArrived = (proof: string): boolean => ARRIVED.test(proof) && !UNDONE.test(proof)
export type Gap = { ask: string, jobs: { id: number, company: string }[] }
const NOT_MINE = 'No, I don\'t have this.'
const NO_WHY = 'A fit needs fit_why beside it: one sentence on why, and the biggest gap. The person reads it to decide.'

export const BLANK = /\[([^\]]+)\]/
const LONGEST_TEXT = 600
export type Room = Limit & { used: number, full: boolean, opens: string | null }
export type Full = { job_id: number, most: number, days: number | null, opens: string | null }
export type Job = {
  id: number, company: string, company_key: string, role: string, url: string | null, posting_key: string | null, source: string | null, place: string | null,
  remote: number | null, pay_min: number | null, pay_max: number | null, pay_currency: string | null, pay_per: string | null, stage: Stage, fit: Fit | null,
  fit_why: string | null, description: string | null, added_at: string, applied_at: string | null, proof: string | null, last_at: string, posted: string | null, needs: string | null, hand_over: string | null, hear_by: string | null, wait_until: string | null, wait_why: string | null, wait_since: string | null, wait_count: number, told: string | null, notes: string | null, own: string | null, offer: string | null, by_text: string | null,
}
export type ByText = { to: string, name: string, words: string, seen_open: string | null, opened_at: string | null }
export type HuntEvent = { id: number, job_id: number | null, at: string, logged_at: string, kind: AnyKind, text: string, who: string, person: string | null, needs_reply: number, answered_at: string | null, source_ref: string | null }
export type Task = { id: number, job_id: number, what: string, due: string | null, minutes: number | null, link: string | null, made_at: string, done_at: string | null, dropped_at: string | null, notes: string | null, own: string | null }
export type AskKind = 'question' | 'apply' | 'reply' | 'sent_unasked' | 'nudge'
export type OnForm = { question: string, boxes?: Record<string, string> }
const SWORN = /\b(consent\w*|certif\w*|acknowledg\w*|attest\w*|agree\w*|authori[sz]\w*)\b/i
export type Ask = { id: number, kind: AskKind, on_form: string | null, to_whom: string | null, draft: string | null, question: string, why: string, choices: string | null, asked_at: string, answer: string | null, answered_at: string | null, dropped_at: string | null, stops: number, first: string | null, first_by: string | null }
export const AT_THE_TOP = 2
const SOON_DAYS = 14
export type Resume = { text: string, at: string, by: string }
export const APPROVED_DRAFT = 'a draft you approved'
export const MY_CALL = 'your agent\'s call'
export type Answer = { id: number, question: string, answer: string, said_by: string, said_at: string, private: number, about: string | null, note: string | null }
export type Meeting = {
  id: number, uid: string, job_id: number | null, title: string, kind: string, starts: string, ends: string, link: string | null, with_whom: string | null, prep: string | null, own: string | null, asked: string | null,
  alerts: string, state: 'booked' | 'cancelled' | 'done' | 'missed', made_at: string, cal_state: 'none' | 'pending' | 'synced' | 'error', cal_ref: string | null, cal_error: string | null, outcome: string | null, by_hand: string | null, not_confirmed: string | null, travel: number | null,
}
export type Hold = { id: number, job_id: number | null, person: string, starts: string, ends: string, made_at: string, state: 'offered' | 'taken' | 'released', loose: number }
export type Busy = { cal: string, uid: string, starts: string, ends: string, title: string, all_day: number }

const TURNS = new Set(['reply', 'interviewed', 'answered', 'follow_up', 'booked', 'moved', 'cancelled', 'missed'])
export const TABS = ['open', 'saved', 'waiting', 'talking', 'interviewing', 'offer', 'quiet', 'rejected', 'ended'] as const
export type Tab = typeof TABS[number]

export type NewJob = {
  company: string, role: string, url?: string, source?: string, place?: string, remote?: boolean, pay_min?: number, pay_max?: number, pay_currency?: string, pay_per?: 'year' | 'hour',
  fit?: Fit, fit_why?: string, description?: string, posted?: string, needs?: Need[], other_site?: string,
}
export type Check = { verdict: 'go' | 'ask' | 'stop', reasons: string[], same_posting: Job | null, at_company: Job[] }

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/
const isOpen = (s: Stage): boolean => (OPEN_STAGES as readonly string[]).includes(s)
const asMoment = (d: string): string => (d.length === 10 ? `${d}T12:00:00.000Z` : d)

export class Refusal extends Error {
  readonly next: string
  constructor(message: string, next = '') { super(message); this.next = next }
}
/** Refuses a word like "tomorrow" in a line that stays on the page until someone reads it. */
export const keeps = (line: string): void => {
  const word = /\b(today|tonight|tomorrow|yesterday)\b(?!\.\w| page)|\bthis (morning|afternoon|evening)\b|\bsince \d{1,2}(:\d\d)? ?[ap]\.?m\b(?!\.?,? (on )?(mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i.exec(line.replace(/["“][^"”]*["”]/g, ''))?.[0]
  if (word) throw new Refusal(`You wrote "${word}". They may read this on another day, when that is wrong.`, 'Give the date instead, like Friday, March 6. If it\'s part of a name, like Tomorrow.io, put the name in double quotes.')
}

const STAGE_AFTER: Partial<Record<AnyKind, Stage>> = {
  applied: 'applied', reply: 'talking', interviewed: 'interviewing', booked: 'interviewing', offer: 'offer', accepted: 'accepted', rejected: 'rejected', withdrawn: 'withdrawn', closed: 'closed', skipped: 'skipped',
}
const DEPTH: Record<Stage, number> = { saved: 0, skipped: 0, closed: 0, applied: 1, talking: 2, interviewing: 3, offer: 4, accepted: 5, rejected: 9, withdrawn: 9 }
const ENDS = new Set<AnyKind>(['accepted', 'rejected', 'withdrawn', 'closed', 'skipped'])
const THEIR_WORD = new Set<AnyKind>([...ENDS, 'reply', 'interviewed', 'booked', 'offer', 'follow_up'])

const step = (stage: Stage, kind: AnyKind): Stage => {
  const next = STAGE_AFTER[kind]
  return next && (ENDS.has(kind) || DEPTH[next] > DEPTH[stage] || (DEPTH[stage] === 9 && DEPTH[next] >= 2) || stage === 'closed' || stage === 'skipped') ? next : stage
}

const overlaps = (a: { starts: string, ends: string }, starts: string, ends: string, gap = 0): boolean =>
  new Date(a.starts).getTime() - gap * 60_000 < new Date(ends).getTime() && new Date(a.ends).getTime() + gap * 60_000 > new Date(starts).getTime()

export type Wish = { text: string, at: string, read: boolean }
export type Looking = { at: string, done: { open: number, left_out: Record<string, number>, left: number } | null }

const twelve = (hm: string): string => { const [h, m] = hm.split(':').map(Number) as [number, number]; return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }

export class Hunt {
  readonly db: Db
  private readonly clock: () => Date
  private readonly systemZone: string
  readonly ear: Ear = new Ear(this)
  constructor(db: Db, clock: () => Date = () => new Date(), systemZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
    this.db = db
    this.clock = clock
    this.systemZone = systemZone
  }

  now(): Date { return this.clock() }
  private stamp(): string { return this.clock().toISOString() }
  private all<T>(sql: string, ...args: (string | number | null)[]): T[] { return this.db.prepare(sql).all(...args) as T[] }
  private one<T>(sql: string, ...args: (string | number | null)[]): T | undefined { return this.db.prepare(sql).get(...args) as T | undefined }
  private run(sql: string, ...args: (string | number | null)[]): number { return Number(this.db.prepare(sql).run(...args).lastInsertRowid) }

  setting(key: string): string | null { return this.one<{ value: string }>('select value from settings where key = ?', key)?.value ?? null }
  set(key: string, value: string | null): void {
    if (value === null) this.run('delete from settings where key = ?', key)
    else this.run('insert into settings (key, value) values (?, ?) on conflict (key) do update set value = excluded.value', key, value)
  }

  rules(): Rules {
    const saved = this.setting('rules')
    return saved === null ? firstRules(this.systemZone) : rulesSchema.parse({ ...firstRules(this.systemZone), ...JSON.parse(saved) })
  }
  endsGuessed(): string[] {
    const open = DAY_KEYS.filter(k => this.rules().hours[k]).flatMap(k => [`${k} from`, `${k} until`]), kept = this.setting('hours_guessed')
    return !this.isSetUp() || kept === '1' ? open : open.filter(e => kept !== null && (JSON.parse(kept) as string[]).includes(e))
  }
  hoursUnsaid(): string | null {
    const ends = this.endsGuessed(), has = (k: DayKey, e: string) => ends.includes(`${k} ${e}`), of = (f: (k: DayKey) => boolean) => DAY_KEYS.filter(f).join(', ')
    return [['how early and how late on', of(k => has(k, 'from') && has(k, 'until'))], ['how early on', of(k => has(k, 'from') && !has(k, 'until'))], ['how late on', of(k => !has(k, 'from') && has(k, 'until'))]].filter(([, days]) => days).map(x => x.join(' ')).join('; ') || null
  }
  hoursGuessed(): boolean { return this.endsGuessed().length > 0 }
  zoneDoubt(): { place: string, zone: string } | null {
    const zone = this.rules().time_zone, doubt = zoneDoubt(zone, this.answers(), this.clock())
    return doubt && this.setting('zone_sure') !== `${zone} ${doubt.place}` ? doubt : null
  }
  isSetUp(): boolean { return this.setting('rules') !== null }
  mailRead(): string | null { return this.setting('mail_read') }
  readMail(): void { this.set('mail_read', this.stamp()) }
  wish(): Wish | null { const w = this.setting('wish'); return w === null ? null : JSON.parse(w) as Wish }
  wishFor(text: string): Wish {
    if (text.trim().length < 8) throw new Refusal('Say a little more: the work you want, and where you live.')
    if (text.length > 4000) throw new Refusal('That is too long. A few sentences are enough.')
    this.set('wish', JSON.stringify({ text: text.trim(), at: this.stamp(), read: false } satisfies Wish)); return this.wish()!
  }
  readWish(): void { const w = this.wish(); if (w && !w.read) this.set('wish', JSON.stringify({ ...w, read: true })) }
  justSaid(): { question: string, answer: string, at: string } | null {
    const w = this.wish(), a = w && this.answeredSince(w.at).findLast(x => x.kind === 'question')
    return a ? { question: a.question, answer: a.answer!, at: a.answered_at! } : null
  }
  looking(): Looking | null { const l = this.setting('looking'); return l === null ? null : JSON.parse(l) as Looking }
  startLooking(): void { this.set('looking', JSON.stringify({ at: this.stamp(), done: null } satisfies Looking)) }
  looked(done: NonNullable<Looking['done']>): void { this.set('looking', JSON.stringify({ at: this.stamp(), done } satisfies Looking)) }
  resume(): Resume | null { const r = this.setting('resume'); return r === null ? null : JSON.parse(r) as Resume }
  saveResume(text: string, by: string, at = this.stamp()): Resume {
    const whole = text.trim()
    if (whole.length < 40) throw new Refusal('That is too short to be a resume. Save the whole text, word for word.')
    if (whole.length > 60_000) throw new Refusal('That is too long to be a resume. Save the text only, without the file around it.')
    if (this.resume()?.text !== whole) { this.set('resume', JSON.stringify({ text: whole, at, by } satisfies Resume)); this.set('resume_next', null) }
    return this.resume()!
  }
  /** Remembers the rules a round of scanning used, once every list that answers was read under them. */
  scanned(): void {
    const since = this.setting('looser_at') ?? ''
    if (!this.one('select 1 from boards where error is null and (read_at is null or read_at < ?)', since)) this.set('rules_scanned', JSON.stringify(this.rules()))
  }
  /** What the person would take now that earlier scans left out, and what was turned down over pay that they have since lowered. */
  looserNow(): { what: string[], pay: { why: string, url: string }[] } {
    const was = this.setting('rules_scanned'), what = was === null ? [] : looser(JSON.parse(was) as Rules, this.rules()), since = this.setting('looser_at') ?? ''
    const over = what.some(w => /lowest (yearly|hourly) pay/.test(w)) ? this.all<{ why: string, url: string }>('select why, url from seen where open = 0 and why is not null and url is not null and passed_at <= ? and posting_key not in (select posting_key from jobs where posting_key is not null) order by passed_at desc', since) : []
    return { what, pay: over.filter(p => /\$ ?\d|\b(pay|pays|paid|salary)\b/i.test(p.why)) }
  }
  agentSeen(): boolean { return this.setting('agent_seen') !== null }
  sawAgent(): void { if (!this.agentSeen()) this.set('agent_seen', this.now().toISOString()) }
  setRules(change: RulesChange): Rules {
    const now = this.rules(), given = Object.entries(change.hours ?? {}).filter(([, h]) => h !== undefined) as [DayKey, { from?: string, until?: string } | null][]
    const next = rulesSchema.parse({ ...now, ...change, hours: { ...now.hours, ...Object.fromEntries(given.map(([k, h]) => [k, h && { ...(now.hours[k] ?? firstRules(now.time_zone).hours.mon), ...h }])) } })
    for (const k of DAY_KEYS) {
      const all = stretches(next.hours[k])
      for (const h of all) if (h.from >= h.until) throw new Refusal(`Interviews can't start at ${h.from} and be over by ${h.until}.`)
      if (all.length === 2 && all[1]!.from < all[0]!.until) throw new Refusal(`${all[0]!.from} to ${all[0]!.until} and ${all[1]!.from} to ${all[1]!.until} overlap. Give one longer stretch, or change the other one too.`)
    }
    if (DAY_KEYS.every(k => next.hours[k] === null)) throw new Refusal('At least one day needs interview hours.')
    const said = given.flatMap(([k, h]) => [...(h?.from ? [`${k} from`] : []), ...(h?.until ? [`${k} until`] : [])]), opened = given.flatMap(([k, h]) => (h && now.hours[k] === null ? [`${k} from`, `${k} until`] : []))
    const guessed = [...this.endsGuessed(), ...opened].filter(e => !said.includes(e) && next.hours[e.slice(0, 3) as DayKey])
    const doubt = change.time_zone === now.time_zone ? zoneDoubt(now.time_zone, this.answers(), this.clock()) : null
    if (doubt) this.set('zone_sure', `${now.time_zone} ${doubt.place}`)
    if (looser(now, next).length) this.set('looser_at', this.stamp())
    this.set('rules', JSON.stringify(next))
    if (next.agent_replies === 'never') for (const r of this.repliesToSend()) { this.reopenAsk(r.id); this.run('update asks set draft = ? where id = ?', r.answer, r.id) }
    this.set('hours_guessed', guessed.length ? JSON.stringify([...new Set(guessed)]) : null)
    return next
  }

  job(id: number): Job {
    const row = this.one<Job>('select * from jobs where id = ?', id)
    if (!row) throw this.one('select 1 from seen where rowid = ?', id) ? new Refusal(`There is no saved job #${id}. A scan showed posting p${id}, which is a different thing.`, 'Save it with save_jobs and its link, then use the number that gives you.') : new Refusal(`There is no job #${id}.`)
    return row
  }
  jobEvents(id: number): HuntEvent[] { return this.all('select * from events where job_id = ? order by at, id', id) }
  jobMeetings(id: number): Meeting[] { return this.all('select * from meetings where job_id = ? order by starts', id) }
  allJobs(): Job[] { return this.all('select * from jobs') }
  allEvents(): HuntEvent[] { return this.all('select * from events where job_id is not null order by at, id') }

  private tabSql(tab: Tab, quietBefore: string): [string, string[]] {
    const now = this.stamp(), soon = `exists (select 1 from meetings m where m.job_id = jobs.id and m.state = 'booked' and m.ends > ?)`
    const quiet = `(stage in ('applied','talking','interviewing','offer') and last_at < ? and not ${soon})`, q = [quietBefore, now]
    if (tab === 'quiet') return [quiet, q]
    if (tab === 'open') return [`(stage in (${OPEN_STAGES.map(s => `'${s}'`).join(',')}) and not ${quiet})`, q]
    if (tab === 'saved' || tab === 'rejected') return [`stage = '${tab}'`, []]
    if (tab === 'ended') return [`stage in ('accepted','withdrawn','closed','skipped')`, []]
    return [`(stage = '${tab === 'waiting' ? 'applied' : tab}' and not ${quiet})`, q]
  }
  tabCounts(quietBefore: string): Record<Tab, number> {
    return Object.fromEntries(TABS.map((t) => { const [sql, args] = this.tabSql(t, quietBefore); return [t, this.one<{ n: number }>(`select count(*) n from jobs where ${sql}`, ...args)!.n] })) as Record<Tab, number>
  }
  upcomingJobs(): Set<number> { return new Set(this.all<{ job_id: number }>(`select distinct job_id from meetings where job_id is not null and state = 'booked' and ends > ?`, this.stamp()).map(r => r.job_id)) }

  jobs(q: { text?: string, stage?: Stage, open?: boolean, tab?: Tab, quietBefore?: string, limit?: number, offset?: number } = {}): { rows: Job[], total: number } {
    const where: string[] = [], args: (string | number)[] = []
    if (q.tab) { if (!q.quietBefore) throw new Error('a tab needs quietBefore'); const [sql, a] = this.tabSql(q.tab, q.quietBefore); where.push(sql); args.push(...a) }
    if (q.stage) { where.push('stage = ?'); args.push(q.stage) }
    if (q.open) where.push(`stage in (${OPEN_STAGES.map(s => `'${s}'`).join(',')})`)
    if (q.text?.trim()) {
      const key = companyKey(q.text)
      const like = `%${q.text.trim().replace(/[\\%_]/g, c => `\\${c}`)}%`
      where.push(`(company_key like ? escape '\\' or role like ? escape '\\' or company like ? escape '\\' or id in (select job_id from events where text like ? escape '\\' or person like ? escape '\\'))`)
      args.push(`%${key.replace(/[\\%_]/g, '')}%`, like, like, like, like)
    }
    const sql = where.length ? ` where ${where.join(' and ')}` : ''
    const total = this.one<{ n: number }>(`select count(*) n from jobs${sql}`, ...args)!.n
    const nearest = `(select min(m.starts) from meetings m where m.job_id = jobs.id and m.state = 'booked' and m.ends > ?)`, now = this.stamp()
    const [order, by]: [string, string[]] = q.tab ? [`${nearest} is null, ${nearest}, case stage when 'offer' then 0 when 'interviewing' then 1 when 'talking' then 1 when 'saved' then 2 else 3 end, case when stage = 'saved' then case fit when 'strong' then 0 when 'good' then 1 when 'stretch' then 3 else 2 end end, case when stage = 'applied' then applied_at end desc, `, [now, now]] : ['', []]
    return { total, rows: this.all(`select * from jobs${sql} order by ${order}last_at desc, id desc limit ? offset ?`, ...args, ...by, q.limit ?? 50, q.offset ?? 0) }
  }

  nos(quietBefore: string, limit: number, offset: number): { rows: (Job & No)[], total: number, counts: Record<GotTo, number> } {
    const [sql, args] = this.tabSql('rejected', quietBefore), counts: Record<GotTo, number> = { talked: 0, wrote: 0, form: 0 }
    for (const r of this.all<{ got_to: GotTo, n: number }>(`select ${GOT_TO} got_to, count(*) n from jobs where ${sql} group by 1`, ...args)) counts[r.got_to] = r.n
    const rows = this.all<Job & No>(`select jobs.*, ${GOT_TO} got_to, (select text from events e where e.job_id = jobs.id and e.kind = 'rejected' order by at desc, id desc limit 1) said from jobs where ${sql} order by case ${GOT_TO} when 'talked' then 0 when 'wrote' then 1 else 2 end, last_at desc, id desc limit ? offset ?`, ...args, limit, offset)
    return { rows, total: counts.talked + counts.wrote + counts.form, counts }
  }

  saveJob(given: NewJob, who: string, at = this.stamp()): { job: Job, made: boolean } {
    const n = { ...given, company: this.knownAs(given.company, given.url) }
    if (n.company.trim() === '' || n.role.trim() === '') throw new Refusal('A job needs a company and a role.')
    if (n.fit && !n.fit_why?.trim()) throw new Refusal(NO_WHY)
    holdsUp(n.fit, n.needs ?? [])
    this.notDenied(n.needs ?? [])
    const key = n.url ? postingKey(n.url) : null
    const known = key ? this.one<Job>('select * from jobs where posting_key = ?', key) : undefined
    if (known) {
      const a = known.company_key, b = companyKey(n.company)
      if (!a.includes(b) && !b.includes(a)) throw new Refusal(`That link is already saved under another company: job #${known.id}, ${known.company}, ${known.role}. Nothing was saved.`, `If it's the same job, use id ${known.id}. If not, one of the two links is wrong: give job #${known.id} its own link with save_jobs first.`)
      return { job: known, made: false }
    }
    if (!key) {
      const twin = this.all<Job>('select * from jobs where company_key = ? and posting_key is null', companyKey(n.company)).find(j => likeness(j.role, n.role) === 1 && (OPEN_STAGES as readonly string[]).includes(j.stage))
      if (twin) return { job: twin, made: false }
    }
    const apart = this.toldApart(n.company, n.other_site)
    const posted = n.posted ? asMoment(n.posted) : key ? this.one<{ posted: string | null }>('select posted from seen where posting_key = ?', key)?.posted : null
    return inTx(this.db, () => {
      const id = this.run(`insert into jobs (company, company_key, role, url, posting_key, source, place, remote, pay_min, pay_max, pay_currency, pay_per, stage, fit, fit_why, description, added_at, last_at, posted)
        values (?,?,?,?,?,?,?,?,?,?,?,?,'saved',?,?,?,?,?,?)`,
      n.company.trim(), companyKey(n.company), n.role.trim(), n.url ?? null, key, n.source ?? null, n.place ?? null, n.remote === undefined ? null : Number(n.remote),
      n.pay_min ?? null, n.pay_max ?? null, n.pay_currency ?? null, n.pay_per ?? null, n.fit ?? null, n.fit_why ?? null, n.description ?? null, at, at, posted ?? null)
      if (n.needs?.length) this.run('update jobs set needs = ? where id = ?', JSON.stringify(n.needs), id)
      this.addEvent({ job_id: id, at, kind: 'saved', text: n.fit_why ?? 'Saved', who })
      if (apart) this.addEvent({ job_id: id, at, kind: 'note', text: apart, who })
      return { job: this.job(id), made: true }
    })
  }

  /** Null when nothing needs telling apart. Throws unless both websites are given and they differ. */
  private toldApart(company: string, other: string | undefined): string | null {
    const site = siteInName(company)
    if (!site || this.one('select 1 x from jobs where company_key = ?', companyKey(company))) return null
    const name = company.replace(/\s*\([^()]*\)\s*$/, ''), sent = this.all<Job>('select * from jobs where company_key = ? and applied_at is not null order by applied_at desc', companyKey(name))[0]
    if (!sent) return null
    const how = `Look at the saved link of job #${sent.id}, or the address its emails came from. If you can't find it, ask_person which ${name} they applied to.`
    if (!other?.trim()) throw new Refusal(`They already applied to a company called ${name}. Nothing was saved.`, `To save this as a different one, give the other company's website too, in other_site. ${how}`)
    const hired = [site, other].find(notTheirs)
    if (hired) throw new Refusal(`${hired.trim()} belongs to a company that runs job forms or email, not to an employer. Nothing was saved.`, how)
    if (sameSite(site, other)) throw new Refusal(`${site} and ${other.trim()} are the same website, so this is the same company. Nothing was saved.`, `Save it as ${name}. What they sent there counts.`)
    return `Saved as a different company from the ${name} applied to on ${sayDay(sent.applied_at!, this.rules().time_zone)}: this one is ${site}, that one is ${other.trim()}.`
  }
  changeJob(id: number, { other_site, ...change }: Partial<NewJob>): Job {
    const before = this.job(id), apart = change.company && companyKey(change.company) !== before.company_key ? this.toldApart(change.company, other_site) : null
    if (change.fit && !(change.fit_why ?? before.fit_why)?.trim()) throw new Refusal(NO_WHY)
    if (change.fit || change.needs) holdsUp(change.fit ?? before.fit, change.needs ?? needsOf(before))
    this.notDenied(change.needs ?? [])
    const cols: Record<string, string | number | null> = {}
    for (const [k, v] of Object.entries(change)) if (v !== undefined) cols[k] = typeof v === 'boolean' ? Number(v) : v as string | number
    if (change.needs) cols.needs = JSON.stringify(change.needs)
    else if (change.fit && before.needs) cols.needs = JSON.stringify(needsOf(before).map(({ ask, have, must }) => ({ ask, have, must })))
    if (change.posted) cols.posted = asMoment(change.posted)
    if (change.company) cols.company_key = companyKey(change.company)
    if (change.url) {
      cols.posting_key = postingKey(change.url)
      const other = this.one<Job>('select * from jobs where posting_key = ? and id <> ?', cols.posting_key, id)
      if (other) throw new Refusal(`That posting is already job #${other.id}, ${other.company}, ${other.role}.`)
    }
    const names = Object.keys(cols)
    if (names.length) this.run(`update jobs set ${names.map(c => `${c} = ?`).join(', ')} where id = ?`, ...names.map(c => cols[c]!), id)
    if (apart) this.addEvent({ job_id: id, at: this.stamp(), kind: 'note', text: apart, who: 'agent' })
    return this.job(id)
  }

  toldThem(jobId: number, said: Told[]): Job {
    const job = this.job(jobId), told = said.map(t => ({ question: t.question.trim(), answer: t.answer.trim() })).filter(t => t.question && t.answer)
    if (!job.applied_at && job.stage === 'saved') throw new Refusal(`Nothing has gone to ${job.company} yet.`, 'Log applied first, with told.')
    this.run('update jobs set told = ? where id = ?', told.length ? JSON.stringify(told) : null, jobId)
    return this.job(jobId)
  }
  private byText(job: Job): ByText {
    if (job.by_text === null || job.hand_over === null || job.stage !== 'saved' || job.applied_at) throw new Refusal('There is no text waiting to go to them.')
    return JSON.parse(job.by_text) as ByText
  }
  textOpened(jobId: number, words: string): Job {
    const t = this.byText(this.job(jobId)), blank = BLANK.exec(words)
    if (words.trim() === '') throw new Refusal('The text is empty.')
    if (blank) throw new Refusal(`Fill in ${blank[1]} first.`)
    this.run('update jobs set by_text = ? where id = ?', JSON.stringify({ ...t, words: words.trim(), opened_at: this.stamp() }), jobId)
    return this.job(jobId)
  }
  textWent(jobId: number, how: 'yes' | 'not_yet' | 'no'): Job {
    const t = this.byText(this.job(jobId))
    if (how === 'yes') return this.log({ job_id: jobId, kind: 'applied', text: `You texted ${t.name}`, who: 'you', told: [{ question: `Text to ${t.name}`, answer: t.words }] }).job
    this.run('update jobs set by_text = ? where id = ?', JSON.stringify({ ...t, opened_at: null }), jobId)
    return how === 'no' ? this.decide(jobId, 'Skip') : this.job(jobId)
  }
  textUnsent(jobId: number): Job {
    const sent = this.jobEvents(jobId).findLast(e => e.kind === 'applied')
    if (!sent || this.job(jobId).by_text === null) throw new Refusal('There is no text here to take back.')
    return this.takeBack(sent.id, 'you')
  }
  handOver(jobId: number, why: string, form: Told[], text?: { to: string, name: string, words: string, open_now: boolean }): Job {
    const job = this.job(jobId)
    if (job.applied_at || job.stage !== 'saved') throw new Refusal(`${job.company} is past that: it is marked ${job.stage}.`)
    if (!job.url) throw new Refusal('Save the link to the form first. They need it to send this.')
    if (why.trim() === '') throw new Refusal('Say why they have to send it themselves, in one line they will read.')
    keeps(why)
    const told = form.map((t): Told => ({ question: t.question.trim(), answer: t.answer.trim(), ...(t.theirs ? { theirs: true } : {}) })).filter(t => t.question && t.answer)
    const digits = text?.to.replace(/\D/g, '') ?? ''
    if (text && (digits.length < 10 || digits.length > 15)) throw new Refusal(`${text.to} isn't a phone number a text can go to.`, 'Give it with its area code, as the ad has it.')
    if (text && (text.name.trim() === '' || text.words.trim() === '')) throw new Refusal('Say who the text goes to, and what it says.')
    if (text && text.words.length > LONGEST_TEXT) throw new Refusal(`That is ${text.words.length} characters. A text is a few short lines.`, `Keep it under ${LONGEST_TEXT}.`)
    const sms: ByText | null = text ? { to: text.to.trim(), name: text.name.trim(), words: text.words.trim(), seen_open: text.open_now ? this.stamp() : null, opened_at: null } : null
    this.run('update jobs set hand_over = ?, told = ?, by_text = ? where id = ?', why.trim(), told.length ? JSON.stringify(told) : null, sms && JSON.stringify(sms), jobId)
    return this.job(jobId)
  }
  handedOver(): Job[] { return this.all<Job>("select * from jobs where hand_over is not null and stage = 'saved' and applied_at is null order by case fit when 'strong' then 0 when 'good' then 1 else 2 end, coalesce(pay_max, pay_min) * case pay_per when 'hour' then 2080 else 1 end desc nulls last, posted desc, id") }
  toRethink(): Job[] { return this.all<Job>("select * from jobs where needs is not null and fit is not null and stage = 'saved' order by id").filter(j => needsOf(j).some(n => n.fresh)) }
  haveIt(jobId: number, ask: string, have: string | null): Job {
    if (!needsOf(this.job(jobId)).some(n => n.ask === ask)) throw new Refusal('That isn\'t one of the things they ask for any more.')
    if (have?.trim() === '') throw new Refusal('Say what you have, in a few words.')
    const mine = have?.trim() ?? null, settled = (n: Need) => (mine === null ? covers(n.ask, ask) : fold(n.ask) === fold(ask) || (n.have === null && covers(ask, n.ask)))
    for (const j of this.all<Job>("select * from jobs where needs is not null and (stage = 'saved' or id = ?)", jobId)) {
      const was = needsOf(j)
      if (was.some(settled)) this.run('update jobs set needs = ? where id = ?', JSON.stringify(was.map(n => (settled(n) ? { ...n, have: mine, fresh: true } : n))), j.id)
    }
    this.saveAnswer({ question: ask, answer: mine ?? NOT_MINE, said_by: 'you' })
    if (mine) for (const a of this.denied()) if (covers(ask, a.question)) this.saveAnswer({ question: a.question, answer: mine, said_by: 'you' })
    return this.job(jobId)
  }
  private denied(): Answer[] { return this.answers().filter(a => a.answer === NOT_MINE) }
  gaps(): Gap[] {
    const no = this.denied(), out: Gap[] = [], open = this.toDecide().rows.flatMap(j => needsOf(j).filter(n => n.must && !n.have && !no.some(a => covers(n.ask, a.question))).map(n => ({ ask: n.ask, job: { id: j.id, company: j.company } })))
    for (const g of open.sort((a, b) => b.ask.length - a.ask.length)) {
      const at = out.filter(o => covers(o.ask, g.ask))
      if (at.length === 0) out.push({ ask: g.ask, jobs: [g.job] })
      for (const o of at) if (!o.jobs.some(j => j.id === g.job.id)) o.jobs.push(g.job)
    }
    return out.sort((a, b) => b.jobs.length - a.jobs.length)
  }
  private notDenied(needs: Need[]): void {
    const denied = this.denied(), wrong = needs.filter(n => n.have && denied.some(a => fold(a.question) === fold(n.ask)))
    if (wrong.length) throw new Refusal(`They said they don't have ${wrong.map(n => `"${n.ask}"`).join(', ')}.`, 'Leave have as null. If they\'ve told you otherwise since, save their words with answers first.')
  }
  private addEvent(e: { job_id: number | null, at: string, kind: AnyKind, text: string, who: string, person?: string, needs_reply?: boolean, source_ref?: string }): number {
    const id = this.run('insert into events (job_id, at, logged_at, kind, text, who, person, needs_reply, source_ref) values (?,?,?,?,?,?,?,?,?)',
      e.job_id, e.at, this.stamp(), e.kind, e.text, e.who, e.person ?? null, Number(e.needs_reply ?? false), e.source_ref ?? null)
    if (e.job_id !== null) this.run(LAST_WORD, e.job_id)
    if (e.job_id !== null && THEIR_WORD.has(e.kind) && !this.jobEvents(e.job_id).some(x => x.at > e.at && THEIR_WORD.has(x.kind))) this.run('update jobs set hear_by = null where id = ? and (? <> \'follow_up\' or hear_by < ?)', e.job_id, e.kind, this.today())
    return id
  }
  appliedThrough(): { company: string, source: string | null, url: string | null }[] { return this.all('select company, source, url from jobs where applied_at is not null') }
  today(): string { return localDate(this.clock(), this.rules().time_zone) }
  setOffer(jobId: number, o: Partial<Offer>): Job {
    for (const k of ['starts', 'answer_by'] as const) if (o[k] && (!DAY_ONLY.test(o[k]) || Number.isNaN(Date.parse(o[k])))) throw new Refusal(`${k} is a day, like 2026-03-06.`, 'Anything looser goes in rest.')
    const was = offerOf(this.job(jobId)), said = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v?.trim() || null]))
    this.run('update jobs set offer = ? where id = ?', JSON.stringify({ ...was, ...said }), jobId)
    return this.job(jobId)
  }
  offers(): Job[] { return this.all<Job>(`select * from jobs where stage = 'offer'`).sort((a, b) => (offerOf(a).answer_by ?? '9').localeCompare(offerOf(b).answer_by ?? '9')) }
  took(): { job: Job, others: Job[] } | null {
    const job = this.one<Job>(`select j.* from jobs j join events e on e.job_id = j.id and e.kind = 'accepted' where j.stage = 'accepted' and e.at > ? and not exists (select 1 from jobs x where x.applied_at > e.at) order by e.at desc`, addIso(this.stamp(), -60))
    const next = new Set(this.upcomingJobs())
    return job ? { job, others: this.all<Job>(`select * from jobs where stage in ('applied', 'talking', 'interviewing', 'offer') order by last_at desc`).filter(j => j.stage !== 'applied' || next.has(j.id)) } : null
  }

  hearBy(jobId: number, day: string, since = this.stamp()): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) throw new Refusal('hear_by is a day, like 2026-03-06.')
    if (day < localDate(new Date(since), this.rules().time_zone)) throw new Refusal(`They can't have promised an answer by ${day}, which is before they said it.`)
    this.run('update jobs set hear_by = ? where id = ?', day, this.job(jobId).id)
  }
  waitOn(jobId: number, wait: { until: string, why: string, theirs?: boolean | undefined } | null): void {
    const job = this.job(jobId)
    if (wait === null) { this.run('update jobs set wait_until = null, wait_why = null, wait_since = null, wait_count = 0 where id = ?', job.id); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(wait.until) || Number.isNaN(Date.parse(wait.until))) throw new Refusal('wait until is a day, like 2026-03-06.')
    if (wait.until <= this.today()) throw new Refusal(`${wait.until} is not after today, so there is nothing to wait for.`)
    if (job.applied_at !== null) throw new Refusal(`#${job.id} has already gone out. A wait is for a job not sent yet.`)
    if (!wait.why.trim()) throw new Refusal('Say why it waits, so the reason is there when it comes back.')
    const count = job.wait_since === null ? 1 : job.wait_count + 1
    if (count >= 3 && !wait.theirs) throw new Refusal(`This would be its hold number ${count}, held since ${job.wait_since}. A job held this long needs a decision: ask the person with ask_person, or pass on it.`, 'If the person asked to hold it again, give their words in why and theirs true.')
    this.run('update jobs set wait_until = ?, wait_why = ?, wait_since = coalesce(wait_since, ?), wait_count = ? where id = ?', wait.until, wait.why.trim(), this.today(), count, job.id)
  }
  waitsOver(): Job[] {
    return this.all<Job>(`select * from jobs where wait_until <= ? and applied_at is null and stage = 'saved' order by wait_until`, this.today())
  }
  ourTurnAgain(): { job: Job, person: string | null, since: string, lapsed: string | null }[] {
    const now = this.clock().getTime(), ago = (days: number) => new Date(now - days * 86_400_000).toISOString()
    const skip = new Set([...this.openAsks().filter(a => a.kind === 'reply').flatMap(a => a.jobs.map(j => j.id)), ...this.repliesToSend().map(r => r.job.id), ...this.toNudge().map(n => n.job.id), ...this.upcomingJobs(), ...this.owedReplies().map(e => e.job.id), ...this.unsettled().map(e => e.job.id), ...this.openTasks().map(t => t.job.id), ...[...this.holds(), ...this.looseOffers(), ...this.unfinishedMeetings()].map(x => x.job_id)])
    return this.all<Job>(`select * from jobs where stage in ('talking', 'interviewing') and hear_by is null and last_at > ? order by last_at`, ago(45)).filter(j => !skip.has(j.id)).flatMap(job => {
      const talk = this.jobEvents(job.id).filter(e => TURNS.has(e.kind)), at = talk.findLastIndex(e => e.kind === 'reply' || e.kind === 'interviewed'), theirs = talk[at]
      if (!theirs) return []
      const ours = talk.slice(at + 1), since = (ours.at(-1) ?? theirs).at, person = talk.findLast(e => e.person)?.person ?? null
      if (ours.some(e => e.kind !== 'answered' && e.kind !== 'follow_up')) return []
      if (theirs.kind === 'interviewed') return ours.some(e => e.kind === 'follow_up') || since > ago(10) ? [] : [{ job, person, since, lapsed: null }]
      if (ours.length !== 1) return []
      const lapsed = this.one<{ ends: string | null }>(`select max(ends) ends from holds where job_id = ? and state = 'offered' and made_at >= ?`, job.id, theirs.at)?.ends ?? null
      return lapsed || since <= ago(7) ? [{ job, person, since, lapsed }] : []
    })
  }
  knowNothing(): { job: Job, starts: string | null }[] {
    const next = new Map(this.meetings(this.stamp(), '2100-01-01T00:00:00.000Z').filter(m => m.state === 'booked').toReversed().map(m => [m.job_id, m.starts]))
    for (const t of this.openTasks()) if (t.due && t.due < (next.get(t.job_id) ?? '9')) next.set(t.job_id, t.due)
    return this.all<Job>(`select * from jobs where needs is null and stage in ('talking', 'interviewing', 'offer') order by last_at desc`)
      .map(job => ({ job, starts: next.get(job.id) ?? null })).sort((a, b) => (a.starts ?? '9').localeCompare(b.starts ?? '9'))
  }
  brokenWord(): { job: Job, person: string | null }[] {
    const ours = new Set([...this.openAsks().filter(a => a.kind === 'reply').flatMap(a => a.jobs.map(j => j.id)), ...this.repliesToSend().map(r => r.job.id), ...this.toNudge().map(n => n.job.id), ...this.upcomingJobs()])
    return this.all<Job>(`select * from jobs where hear_by < ? and stage in ('applied', 'talking', 'interviewing', 'offer') order by hear_by`, this.today())
      .filter(j => !ours.has(j.id)).map(job => ({ job, person: this.jobEvents(job.id).findLast(e => e.person)?.person ?? null }))
  }

  underFloor(pay: number | null | undefined, per: string | null | undefined, currency?: string | null): string | null {
    const land = landOf(this.rules())
    if (currency && currency !== land.currency) return null
    const floor = floorFor(this.rules(), per)
    const say = (x: number) => x.toLocaleString('en-US', Number.isInteger(x) ? {} : { minimumFractionDigits: 2 })
    return floor !== null && pay !== null && pay !== undefined && pay < floor ? `It pays at most ${say(pay)} ${per === 'hour' ? 'an hour' : 'a year'}${land === US ? '' : ` ${land.currency}`} and the floor is ${say(floor)}.` : null
  }
  private sentTo(company: string): Job[] {
    const rules = this.rules(), since = new Date(this.clock().getTime() - rules.company_days * 86_400_000).toISOString()
    return this.all<Job>('select * from jobs where company_key = ? and (applied_at >= ? or (applied_at is null and stage = \'applied\')) order by applied_at desc', companyKey(company), since)
  }
  homeState(): string | null { if (landOf(this.rules()) !== US) return null; const place = basicAnswer('City and state', this.answers())?.answer; return place ? stateOf(place) : null }
  room(company: string, limits: Limit[] = [], at = this.clock()): Room | null {
    const key = companyKey(company), sent = this.all<{ applied_at: string, ended: string | null }>(`select applied_at, (select min(e.at) from events e where e.job_id = jobs.id and e.kind in (${DONE_STAGES.map(s => `'${s}'`).join(', ')}) and e.at >= jobs.applied_at and jobs.stage in (${DONE_STAGES.map(s => `'${s}'`).join(', ')})) as ended from jobs where company_key = ? and applied_at <= ? order by applied_at desc`, key, at.toISOString())
    if (sent.length === 0) return null
    const said = limits.length ? limits : this.all<{ text: string }>(`select e.text from events e join jobs j on j.id = e.job_id where j.company_key = ? and e.kind in ('note', 'receipt', 'reply', 'rejected') and e.text like '%appl%' union all select description from jobs where company_key = ? and description like '%appl%'`, key, key).flatMap(r => limitsIn(r.text))
    return said.map((l): Room => {
      if (l.days === null) { const open = sent.filter(j => j.ended === null || j.ended > at.toISOString()).length; return { ...l, used: open, full: open >= l.most, opens: null } }
      const since = new Date(at.getTime() - l.days * 86_400_000).toISOString(), used = sent.filter(j => j.applied_at > since), full = used.length >= l.most
      return { ...l, used: used.length, full, opens: full ? new Date(Date.parse(used[l.most - 1]!.applied_at) + l.days * 86_400_000).toISOString() : null }
    }).sort((x, y) => Number(y.full) - Number(x.full) || (y.opens ?? '').localeCompare(x.opens ?? '') || (x.most - x.used) - (y.most - y.used))[0] ?? null
  }
  full(): Full[] {
    const saved = this.all<Job>(`select * from jobs where stage = 'saved' and company_key in (select company_key from jobs where applied_at is not null)`)
    return saved.flatMap((j) => { const r = this.room(j.company, limitsIn(j.description ?? '')); return r?.full ? [{ job_id: j.id, most: r.most, days: r.days, opens: r.opens }] : [] })
  }
  opened(): Job[] {
    return this.all<Job>(`select * from jobs where stage = 'saved' and company_key in (select company_key from jobs where applied_at is not null) order by added_at`)
      .filter((j) => { const limits = limitsIn(j.description ?? ''), now = this.room(j.company, limits); return now !== null && !now.full && this.room(j.company, limits, new Date(j.added_at))?.full === true })
  }
  shut(company: string, role: string, text: string | null = null, url: string | null = null): 'already applied to' | 'company at its limit' | 'never-apply list' | null {
    const rules = this.rules(), other = new Set(this.elsewhere(company, url)?.jobs.map(j => j.id)), sent = this.sentTo(company).filter(j => !other.has(j.id))
    return rules.never.some(c => companyKey(c) === companyKey(company)) ? 'never-apply list'
      : sent.some(j => likeness(j.role, role) === 1) ? 'already applied to'
        : sent.filter(j => j.applied_at !== null).length >= rules.per_company ? 'company at its limit' : sent.length > 0 && this.room(company, limitsIn(text ?? ''))?.full ? 'company at its limit' : null
  }
  twin(company: string, role: string, url?: string): string | null {
    const j = this.sentTo(company).find(j => likeness(j.role, role) >= 0.8)
    if (j) return `looks like job #${j.id}, ${j.role}, already sent`
    const s = url && this.all<Job>('select * from jobs where company_key = ? and url is not null and posting_key != ?', companyKey(company), postingKey(url)).find(k => likeness(k.role, role) === 1 && sameNumber(k.url!, url))
    return s ? `looks like job #${s.id}, ${s.role}, saved from another link` : null
  }
  whoIsHere(names: string[]): { name: string, jobs: Job[], close: Job[] }[] {
    const all = this.all<Job>('select * from jobs order by applied_at'), words = (s: string) => ` ${fold(s)} `
    return [...new Map(names.filter(n => n.trim()).map(n => [companyKey(n), n.trim()])).entries()].map(([key, name]) => {
      const jobs = all.filter(j => j.company_key === key)
      return { name, jobs, close: jobs.length ? [] : all.filter(j => words(j.company).includes(words(name)) || words(name).includes(words(j.company))) }
    })
  }
  sayRoom(company: string, r: Room): string {
    const zone = this.rules().time_zone, said = r.line.replace(/"/g, '\'')
    if (r.days === null) return r.full ? `${company} takes ${r.most} open ${r.most === 1 ? 'application' : 'applications'} from one person at a time, and ${r.used === 1 ? 'one is' : `${r.used} are`} open: "${said}" The next can go once they turn one down. Save this one now if it fits, and log every no they send: today brings it up then.`
      : `${company} takes ${r.most} open applications from one person at a time, and this would be number ${r.used + 1}: "${said}"${r.used + 1 === r.most ? ' It is the last one, so be sure it is the best job there.' : ''}`
    return r.opens ? `${company} takes ${r.most} ${r.most === 1 ? 'application' : 'applications'} from one person in ${r.days} days, for all its jobs together, and ${r.used === 1 ? 'one has' : `${r.used} have`} gone out: "${said}" The next can go on ${sayDay(r.opens, zone)}. Save this one now if it fits. today brings it up that day.`
      : `${company} takes ${r.most} applications from one person in ${r.days} days, and this would be number ${r.used + 1}: "${said}"${r.used + 1 === r.most ? ' It is the last one, so be sure it is the best job there.' : ''}`
  }
  boardNames(): Map<string, string> {
    const seen = new Map<string, Map<string, number>>()
    for (const j of this.all<{ company: string, url: string }>('select company, url from jobs where url is not null order by id')) { const p = postingOf(j.url), at = p && `${p.ats}/${p.board.toLowerCase()}`; if (at) { const n = seen.get(at) ?? new Map<string, number>(); n.set(j.company, (n.get(j.company) ?? 0) + 1); seen.set(at, n) } }
    return new Map([...seen].map(([at, n]) => [at, [...n].sort((a, b) => b[1] - a[1])[0]![0]]))
  }
  knownAs(company: string, url: string | null | undefined, at = this.boardNames()): string {
    const p = url ? postingOf(url) : null, known = p && at.get(`${p.ats}/${p.board.toLowerCase()}`)
    const b = companyKey(company), a = known ? companyKey(known) : null
    const name = known && a && (a.startsWith(b) || b.startsWith(a)) ? known : company
    if (!p || companyKey(name).includes('@') || this.one('select 1 x from jobs where company_key = ? and applied_at is not null', companyKey(name))) return name
    const named = this.one<{ company: string }>('select company from jobs where company_key = ? and applied_at is not null order by applied_at desc', companyKey(p.board))
    return named?.company ?? name
  }
  triesAt(): Map<string, number> {
    const since = new Date(this.clock().getTime() - this.rules().company_days * 86_400_000).toISOString()
    return new Map(this.all<{ k: string, n: number }>('select company_key k, count(*) n from jobs where applied_at >= ? group by company_key', since).map(r => [r.k, r.n]))
  }
  sentThere(company: string): string | null {
    const zone = this.rules().time_zone, jobs = this.all<Job>('select * from jobs where company_key = ? and applied_at is not null order by applied_at desc', companyKey(company))
    return jobs.length ? `${jobs.slice(0, 4).map(j => `${j.role} (sent ${localDate(new Date(j.applied_at!), zone)}, ${stands(j)})`).join('; ')}${jobs.length > 4 ? `; and ${jobs.length - 4} more` : ''}` : null
  }
  /** Applications sent to this name through another careers page than this posting's: two companies can share a name. */
  elsewhere(company: string, url: string | null | undefined): { here: string, there: string, jobs: Job[] } | null {
    const p = url ? postingOf(url) : null
    if (!p) return null
    const site = (ats: string, board: string | null) => `${ats[0]!.toUpperCase()}${ats.slice(1)}${board ? ` (${board})` : ''}`, jobs: Job[] = [], there = new Set<string>()
    for (const j of this.all<Job>('select * from jobs where company_key = ? and applied_at is not null', companyKey(company))) {
      const q = j.url ? postingOf(j.url) : null, ats = q?.ats ?? (j.url ? undefined : /^(ashby|greenhouse|lever|workable)$/i.exec(j.source?.trim() ?? '')?.[1]?.toLowerCase())
      if (ats === undefined) continue
      if (ats === p.ats && (!q || q.board.toLowerCase() === p.board.toLowerCase())) return null
      jobs.push(j); there.add(site(ats, q?.board ?? null))
    }
    return jobs.length ? { here: site(p.ats, p.board), there: [...there].join(' and '), jobs } : null
  }
  passedOn(key: string): string | null {
    const p = this.one<{ why: string, passed_at: string }>('select why, passed_at from seen where posting_key = ? and open = 0 and why is not null', key)
    return p ? `You passed on this posting on ${sayDay(p.passed_at, this.rules().time_zone)}: "${p.why}".` : null
  }
  check(asked: { company: string, role?: string, url?: string, pay_max?: number, pay_per?: 'year' | 'hour', limits?: Limit[] }): Check {
    const n = { ...asked, company: this.knownAs(asked.company, asked.url) }
    const rules = this.rules(), reasons: string[] = []
    let verdict: Check['verdict'] = 'go'
    const worse = (v: 'ask' | 'stop', why: string) => { reasons.push(why); if (v === 'stop' || verdict === 'go') verdict = v }
    const key = n.url ? postingKey(n.url) : null
    const same = key ? this.one<Job>('select * from jobs where posting_key = ?', key) ?? null : null
    const ck = companyKey(n.company)
    const atCompany = this.all<Job>('select * from jobs where company_key = ? order by coalesce(applied_at, added_at) desc', ck)
    const day = (iso: string) => localDate(new Date(iso), rules.time_zone)
    if (same?.applied_at) worse('stop', `Already applied to this exact posting on ${day(same.applied_at)} (job #${same.id}).`)
    else if (same?.stage === 'applied') worse('stop', `Already applied to this exact posting, on a date nobody wrote down (job #${same.id}).`)
    else if (same && (DONE_STAGES as readonly string[]).includes(same.stage)) worse('ask', `This posting was marked ${same.stage} (job #${same.id}).`)
    const no = key && !same ? this.passedOn(key) : null
    if (no) worse('stop', `${no} If that has changed, save the job first: that takes the pass back.`)
    if (rules.never.some(c => companyKey(c) === ck)) worse('stop', `${n.company} is on the never-apply list.`)
    const waits = (same ? [same] : atCompany.filter(j => n.role !== undefined && likeness(j.role, n.role) === 1)).find(j => j.wait_until !== null && j.wait_until > this.today() && j.applied_at === null)
    if (waits) worse('stop', `Held until ${waits.wait_until} (job #${waits.id}): "${waits.wait_why}". It comes back in today on ${waits.wait_until}. If the reason is gone, clear it with save_jobs id ${waits.id} and wait null, then check again.`)
    const apart = this.elsewhere(n.company, n.url), full = apart ? 'ask' : 'stop'
    const since = new Date(this.clock().getTime() - rules.company_days * 86_400_000).toISOString()
    const recent = atCompany.filter(j => j.applied_at !== null && j.applied_at >= since && j.id !== same?.id)
    if (recent.length >= rules.per_company) worse(full, `${recent.length} applications to ${n.company} in the last ${rules.company_days} days, and the limit is ${rules.per_company}.`)
    else if (recent.length > 0) reasons.push(`Already applied to ${n.company} ${recent.length === 1 ? 'once' : `${recent.length} times`} in the last ${rules.company_days} days: ${recent.map(j => `${j.role} (sent ${day(j.applied_at!)}, ${stands(j)})`).join('; ')}.`)
    const theirs = this.room(n.company, n.limits ?? limitsIn(same?.description ?? ''))
    if (theirs && !same?.applied_at) { if (theirs.full) worse(full, this.sayRoom(n.company, theirs)); else reasons.push(this.sayRoom(n.company, theirs)) }
    if (apart) reasons.unshift(`FIRST, IS IT THE SAME COMPANY? This posting is on ${apart.here}. What went to ${n.company} before went through ${apart.there}. Two companies can share a name, and one company can have two careers pages. Compare each one's website address: the posting's own company link, and for the earlier one its saved link, or the address its receipt or reply email came from. The same address means the same company, however different the pages look. Only if the two addresses differ, save this posting with the company name and its address, like "${n.company} (theirs.com)", with the other one's address in other_site, and run this again. If you can't find an address for the earlier one, ask_person which ${n.company} they applied to. Never rename to get past a stop on a guess.`)
    const alike = atCompany.length ? [] : this.whoIsHere([n.company])[0]!.close.filter(j => j.applied_at !== null && ` ${fold(j.company)} ${fold(n.company)} `.split(' ')[1] === fold(n.company).split(' ')[0])
    if (alike.length) reasons.push(`This may be a company they already applied to under another name: ${alike.slice(-4).map(j => `${j.company}, ${j.role} (job #${j.id}, sent ${day(j.applied_at!)}, ${stands(j)})`).join('; ')}. Look before you send. If it is, save this one under that name.`)
    const undated = atCompany.filter(j => j.stage === 'applied' && j.applied_at === null && j.id !== same?.id)
    if (undated.length) reasons.push(`Also applied to ${n.company}, on a date nobody wrote down: ${undated.map(j => `${j.role} (job #${j.id})`).join('; ')}.`)
    if (n.role) {
      const twin = [...recent, ...undated].find(j => likeness(j.role, n.role!) >= 0.8)
      if (twin) worse('ask', `"${twin.role}" there (job #${twin.id}) looks like the same role, posted again or on another site.`)
    }
    const talking = atCompany.filter(j => j.id !== same?.id && ['talking', 'interviewing', 'offer'].includes(j.stage))
    if (talking.length > 0) worse('ask', `They are already in touch about ${talking.map(j => `${j.role} (job #${j.id})`).join(', ')}. A second application can look careless.`)
    const pay = n.pay_max ?? same?.pay_max ?? undefined, per = n.pay_per ?? same?.pay_per ?? 'year'
    const home = this.homeState(), closed = home && same?.description ? shutsOut(same.description, home) : null
    if (closed) worse('ask', `They don't seem to hire where the person lives, ${home}: "${closed.slice(0, 300)}"`)
    const visa = rules.needs_sponsor && same?.description ? sponsors(same.description, rules.needs_sponsor) : null
    if (visa?.says === 'no') worse('stop', `They won't sponsor a visa, and the person needs one: "${visa.line.slice(0, 300)}"`)
    else if (visa) reasons.push(`On sponsoring a visa they say: "${visa.line.slice(0, 300)}"`)
    else if (rules.needs_sponsor) reasons.push('The posting doesn\'t say whether they sponsor visas. Say it on the form where it asks, and have the person ask in the first message, before any interview.')
    const low = this.underFloor(pay, per, n.pay_max === undefined ? same?.pay_currency : null)
    if (low) worse('ask', low)
    if (rules.agent_applies === 'never') worse('ask', 'The person sends applications themselves, so don\'t fill in or send this form. Save the job with fit and fit_why, and put what the form asks, answered, in hand_over: they copy it from their dashboard, with the link, and press Submit.')
    if (rules.agent_applies === 'asks' && verdict === 'go') {
      const approved = same && this.approval(same.id)
      if (approved === 'Apply') reasons.push('The person approved this one.')
      else if (approved) worse('stop', `The person said: ${approved}.`)
      else worse('ask', 'The person approves each application before it goes out. Don\'t fill in or send this form yet. Use ask_person with approve_job, then work on other jobs: today shows their answer.')
    }
    const took = this.took()
    if (took) worse('stop', `They took a job at ${took.job.company}. Apply only if they tell you they are still looking.`)
    for (const a of this.stoppedBy()) worse('stop', a.answer === null ? `Nothing goes out until the person answers question #${a.id}, "${a.question}" What employers are told may be wrong until then.` : `The person answered "${a.question}": "${a.answer}". Put right whatever that changes first, then call ask_person with carry_on ${a.id}.`)
    return { verdict, reasons, same_posting: same, at_company: atCompany.filter(j => j.id !== same?.id).slice(0, 10) }
  }

  log(e: { job_id: number, kind: EventKind, text: string, who: string, at?: string, person?: string, needs_reply?: boolean, source_ref?: string, asked?: string, hear_by?: string, told?: Told[], offer?: Partial<Offer> }): { event: number, job: Job } {
    const job = this.job(e.job_id), zone = this.rules().time_zone
    const at = e.at ? parseWhen(e.at, zone).toISOString() : this.stamp()
    if (new Date(at).getTime() > this.clock().getTime() + 5 * 60_000) throw new Refusal(`${sayWhen(at, zone)} hasn't happened yet. log_event is for what has happened; book is for what will.`)
    if (e.text.trim() === '') throw new Refusal('Say what happened.')
    if (e.kind === 'note' && e.asked?.trim()) this.theyAsked(job.id, e.asked)
    if (e.told?.length && e.kind !== 'applied') throw new Refusal('told goes with applied.', `For an application already logged, give it to save_jobs with id ${job.id}.`)
    if (e.offer && e.kind !== 'offer') throw new Refusal('offer goes with kind offer.', 'If they changed what they offer, log offer again with what is new.')
    if (e.kind === 'applied') {
      if (job.applied_at) throw new Refusal(`Job #${job.id} was already applied to on ${sayWhen(job.applied_at, zone)}: ${job.proof}`)
      const undone = UNDONE.exec(e.text)?.[0]
      if (undone) throw new Refusal(`That page says "${undone}", so it isn't in yet. Nothing was logged.`, 'Finish what it still wants and log the words that come after. If a step is the person\'s to do, save_jobs hand_over puts it on their dashboard. If the application is in and this is only an extra, like a survey, quote just the words that say it arrived.')
      if (e.text.trim().length < 8) throw new Refusal('An application counts as sent only with proof: the words the page showed after Submit, or the subject of the email confirming it.', 'Put them in text.')
    }
    const asked = e.kind === 'interviewed' ? e.asked?.trim() ?? '' : '', booked = e.kind === 'interviewed' ? this.unfinishedMeetings().find(m => m.job_id === job.id && Math.abs(Date.parse(m.starts) - Date.parse(at)) < 36 * 3_600_000) : undefined
    if (booked) {
      this.finishMeeting(booked.id, 'done', e.text, e.who, asked, e.hear_by)
      return { event: this.jobEvents(job.id).findLast(x => x.kind === 'interviewed')!.id, job: this.job(job.id) }
    }
    return inTx(this.db, () => {
      const event = this.addEvent({ ...e, text: asked ? `${e.text}\nThey asked:\n${asked}` : e.text, at, needs_reply: e.kind === 'reply' && (e.needs_reply ?? false) })
      if (e.kind === 'interviewed') this.run(`insert into meetings (uid, job_id, title, kind, starts, ends, with_whom, alerts, state, made_at, cal_state, outcome, asked) values (?,?,?,'call',?,?,?,'[]','done',?,'none',?,?)`,
        `${randomUUID()}@job-hunter-mcp`, job.id, `${job.company}, call`, new Date(Date.parse(at) - 30 * 60_000).toISOString(), at, e.person ?? null, this.stamp(), e.text, asked || null)
      if (e.hear_by) this.hearBy(job.id, e.hear_by, at)
      if (e.kind === 'reply' && e.needs_reply === false) this.run('update events set answered_at = at where id = ?', event)
      if (e.kind === 'applied') this.run('update jobs set applied_at = ?, proof = ? where id = ?', at, e.text.trim(), job.id)
      if (e.told?.length) this.toldThem(job.id, e.told)
      if (e.kind === 'offer') { this.setOffer(job.id, e.offer ?? {}); this.run('update jobs set hear_by = null where id = ?', job.id) }
      const settled = e.kind === 'answered' || e.kind === 'interviewed' || (e.kind === 'note' && e.needs_reply === false)
      if (settled) this.run('update events set answered_at = ? where job_id = ? and needs_reply = 1 and answered_at is null and at <= ?', at, job.id, at)
      if (ENDS.has(e.kind)) {
        this.run('update events set answered_at = ? where job_id = ? and needs_reply = 1 and answered_at is null', at, job.id)
        this.run(`update holds set state = 'released' where job_id = ? and state = 'offered'`, job.id)
      }
      const settles: AskKind[] = ENDS.has(e.kind) ? ['apply', 'reply'] : e.kind === 'applied' ? ['apply'] : settled ? ['reply'] : []
      for (const kind of settles) this.run('update asks set dropped_at = ? where answered_at is null and dropped_at is null and kind = ? and id in (select ask_id from ask_jobs where job_id = ?)', this.stamp(), kind, job.id)
      const endedLater = this.jobEvents(job.id).some(x => x.at > at && STAGE_AFTER[x.kind] === job.stage && ENDS.has(x.kind))
      if (!endedLater) this.run('update jobs set stage = ? where id = ?', step(job.stage, e.kind), job.id)
      const once = e.kind === 'note' && job.applied_at === null ? jobLimitIn(e.text) : null
      if (once) {
        const last = this.one<{ at: string | null }>('select max(applied_at) as at from jobs where company_key = ? and id != ? and applied_at is not null', job.company_key, job.id)?.at ?? at
        const until = localDate(new Date(new Date(last).getTime() + once.days * 86_400_000), zone)
        if (until > this.today()) this.waitOn(job.id, { until, why: `Their form refused it: "${once.line}"` })
      }
      return { event, job: this.job(job.id) }
    })
  }

  reword(id: number, text: string): Job {
    const e = this.one<HuntEvent>('select * from events where id = ?', id), words = text.trim()
    if (!e || e.job_id === null) throw new Refusal(`There is no entry #${id}.`, 'find_jobs with a job id shows the number of every entry.')
    if (!(EVENT_KINDS as readonly string[]).includes(e.kind)) throw new Refusal(`Entry #${id} was written by the app itself.`, 'Change or cancel the meeting with book instead.')
    if (words === '') throw new Refusal('Say what it should read.')
    return inTx(this.db, () => {
      this.run('update events set text = ? where id = ?', words, id)
      if (e.kind === 'applied') this.run('update jobs set proof = ? where id = ?', words, e.job_id)
      return this.job(e.job_id!)
    })
  }

  takeBack(id: number, who: string, why = ''): Job {
    const e = this.one<HuntEvent>('select * from events where id = ?', id), zone = this.rules().time_zone
    if (!e || e.job_id === null) throw new Refusal(`There is no entry #${id}.`, 'find_jobs with a job id shows the number of every entry.')
    if (!(EVENT_KINDS as readonly string[]).includes(e.kind)) throw new Refusal(`Entry #${id} was written by the app itself.`, 'Change or cancel the meeting with book instead.')
    const job = this.job(e.job_id)
    return inTx(this.db, () => {
      this.run('delete from events where id = ?', id)
      this.run(LAST_WORD, job.id)
      if (e.kind === 'applied') this.run('update jobs set applied_at = null, proof = null, told = case when hand_over is not null and by_text is null then told end where id = ?', job.id)
      if (e.kind === 'interviewed') this.run(`delete from meetings where job_id = ? and ends = ? and state = 'done' and cal_state = 'none'`, job.id, e.at)
      if (e.kind === 'answered' || e.kind === 'interviewed' || e.kind === 'note') this.run('update events set answered_at = null where job_id = ? and answered_at = ?', job.id, e.at)
      if (STAGE_AFTER[e.kind]) this.stageNow(job.id)
      if (who !== 'you') this.addEvent({ job_id: job.id, at: this.stamp(), kind: 'note', text: `Took back "${e.kind}" from ${sayWhen(e.at, zone)}, which said: ${e.text}${why ? `. Why: ${why}` : ''}`, who })
      return this.job(job.id)
    })
  }

  private stageNow(jobId: number): void {
    this.run(LAST_WORD, jobId)
    this.run('update jobs set stage = ? where id = ?', this.jobEvents(jobId).sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id).reduce((s, x) => step(s, x.kind), 'saved' as Stage), jobId)
  }
  join(double: number, keep: number, who: string): Job {
    const d = this.job(double), k = this.job(keep)
    if (d.id === k.id) throw new Refusal('That is one job, not two.')
    if (d.url && k.url && d.posting_key !== k.posting_key && !(d.company_key === k.company_key && likeness(d.role, k.role) === 1 && sameNumber(d.url, k.url))) throw new Refusal(`These are two postings: ${d.url} and ${k.url}.`, 'If one of the links is wrong, put it right with save_jobs first.')
    return inTx(this.db, () => {
      const had = this.jobEvents(k.id), same = (e: HuntEvent) => had.some(x => x.kind === e.kind && (x.text === e.text || (e.source_ref !== null && x.source_ref === e.source_ref)))
      for (const e of this.jobEvents(d.id)) if (e.kind !== 'saved' && !(e.kind === 'applied' && k.applied_at) && !same(e)) this.run('update events set job_id = ? where id = ?', k.id, e.id)
      for (const t of ['meetings', 'holds', 'tasks']) this.run(`update ${t} set job_id = ? where job_id = ?`, k.id, d.id)
      this.run('insert or ignore into ask_jobs (ask_id, job_id) select ask_id, ? from ask_jobs where job_id = ?', k.id, d.id)
      this.run('delete from jobs where id = ?', d.id)
      const fill = ['url', 'posting_key', 'source', 'place', 'remote', 'pay_min', 'pay_max', 'pay_currency', 'pay_per', 'fit', 'fit_why', 'needs', 'description', 'posted', 'hear_by', 'applied_at', 'proof', 'told', 'notes', 'own'] as const
      for (const c of fill) if (k[c] === null && d[c] !== null) this.run(`update jobs set ${c} = ? where id = ?`, d[c] as string | number, k.id)
      this.addEvent({ job_id: k.id, at: this.stamp(), kind: 'note', text: `It was here twice, the second time as ${d.company}, ${d.role}. Now it's one.`, who })
      this.stageNow(k.id)
      return this.job(k.id)
    })
  }
  removeJob(id: number): void {
    const job = this.job(id), next = this.jobMeetings(id).find(m => m.state === 'booked' && m.ends > this.stamp())
    if (next) throw new Refusal(`${next.title} is still booked with ${job.company}. Cancel it first.`)
    inTx(this.db, () => {
      this.run('delete from asks where id in (select ask_id from ask_jobs where job_id = ?) and id not in (select ask_id from ask_jobs where job_id <> ?)', id, id)
      this.run(`delete from meetings where job_id = ? and (state = 'done' or cal_state in ('none', 'synced'))`, id)
      this.run('delete from jobs where id = ?', id)
    })
  }

  ask(a: { question: string, why: string, choices?: string[], jobs?: number[], kind?: AskKind, on_form?: OnForm, to_whom?: string, draft?: string, stops?: boolean, first?: { cost: string, by: string } }): Ask {
    const at = new Set((a.jobs ?? []).map(id => this.job(id).company_key))
    if (at.size > 1 && aboutThem(a.question)) throw new Refusal('That question is about one company, and these jobs are at different ones.', 'Ask it once for each.')
    const bad = a.on_form?.boxes ? Object.keys(a.on_form.boxes).filter(c => !(a.choices ?? []).includes(c)) : []
    if (bad.length) throw new Refusal(`${bad.map(c => `"${c}"`).join(', ')} ${bad.length === 1 ? 'is' : 'are'} not one of the choices you're giving them.`, 'boxes maps each of your choices to the form\'s own box, so its keys are your choices, word for word.')
    if (a.on_form && SWORN.test(a.on_form.question) && new Set((a.jobs ?? []).map(id => this.job(id).company_key)).size !== 1) throw new Refusal('A consent or something they certify counts for one company only.', 'Ask it with the jobs at that one company, and again for the next one.')
    const kind = a.kind ?? 'question', open = kind === 'question' ? this.openAsks().find(o => o.kind === 'question' && (fold(o.question) === fold(a.question) || !a.choices && o.choices === null && likeness(o.question, a.question) >= 0.85) && (!aboutThem(a.question) || this.askJobs(o.id).every(j => at.has(j.company_key)))) : undefined
    const first = a.first ? a.first.cost.trim() : null, by = a.first?.by ?? null, today = this.today()
    if (by !== null && (!/^\d{4}-\d\d-\d\d$/.test(by) || by < today || by > addDays(today, SOON_DAYS))) throw new Refusal(`${by} isn't a day in the next two weeks.`, 'Only a question that costs them something that soon goes to the top. Ask this one without first.')
    if (first !== null && (first === '' || first.length > 140 || /[$€£!]/.test(first))) throw new Refusal('The cost line is one short plain fact, with no amounts and no exclamation marks.', 'Like: The contract starts January 4. Amounts go in why.')
    if (kind === 'question') keeps(`${a.why} ${first ?? ''}`)
    const top = this.openAsks().filter(o => o.first !== null && o.id !== open?.id)
    if (first && top.length >= AT_THE_TOP) throw new Refusal(`${top.map(o => `#${o.id} "${o.question}"`).join(' and ')} ${top.length === 1 ? 'is' : 'are'} at the top already.`, 'Only two fit there, or none of them stands out. Ask this one without first, or, if one of those has stopped costing them anything, call ask_person with to_the_rest and its number.')
    return inTx(this.db, () => {
      if (open && (a.stops || first || fold(open.question) === fold(a.question))) this.run('update asks set why = ? where id = ?', a.why.trim(), open.id)
      if (open && a.choices) this.run('update asks set choices = ? where id = ?', JSON.stringify(a.choices), open.id)
      if (open && a.on_form) this.run('update asks set on_form = ? where id = ?', JSON.stringify(a.on_form), open.id)
      if (open && a.stops) this.run('update asks set stops = 1 where id = ?', open.id)
      if (open && first) this.run('update asks set first = ?, first_by = ? where id = ?', first, by, open.id)
      const id = open?.id ?? this.run('insert into asks (kind, question, why, choices, to_whom, draft, asked_at, stops, first, first_by) values (?,?,?,?,?,?,?,?,?,?)', kind, a.question.trim(), a.why.trim(), a.choices ? JSON.stringify(a.choices) : null, a.to_whom ?? null, a.draft ?? null, this.stamp(), Number(a.stops ?? false), first, by)
      if (!open && a.on_form) this.run('update asks set on_form = ? where id = ?', JSON.stringify(a.on_form), id)
      for (const j of a.jobs ?? []) this.run('insert or ignore into ask_jobs (ask_id, job_id) values (?,?)', id, j)
      return this.one<Ask>('select * from asks where id = ?', id)!
    })
  }
  approval(jobId: number): string | null {
    return this.one<Ask>('select a.* from asks a join ask_jobs k on k.ask_id = a.id where k.job_id = ? and a.answer is not null and a.kind = ? order by a.answered_at desc', jobId, 'apply')?.answer ?? null
  }
  askApproval(jobId: number): Ask {
    const job = this.job(jobId)
    const open = this.openAsks().find(o => o.kind === 'apply' && o.jobs.some(j => j.id === jobId))
    if (open) return open
    return this.ask({ question: `Apply to ${job.company} for ${job.role}?`, why: job.fit_why ?? 'It matches what you asked for.', kind: 'apply', choices: ['Apply', 'Skip'], jobs: [jobId] })
  }
  decide(jobId: number, say: 'Apply' | 'Skip' | null): Job {
    const job = this.job(jobId)
    if (job.applied_at || job.stage === 'applied') throw new Refusal(`The application to ${job.company} has already gone out.`)
    if (say) { this.answerAsk(this.askApproval(jobId).id, say); return this.job(jobId) }
    return inTx(this.db, () => {
      this.run(`update asks set answer = null, answered_at = null, dropped_at = ? where kind = 'apply' and dropped_at is null and id in (select ask_id from ask_jobs where job_id = ?)`, this.stamp(), jobId)
      if (job.stage === 'skipped') this.unskip(jobId)
      return this.job(jobId)
    })
  }
  toDecide(): { rows: Job[], total: number } {
    const mine = this.rules().agent_applies !== 'itself', asked = new Set(this.openAsks().filter(a => a.kind === 'apply').map(a => a.jobs[0]!.id)), yes = new Set(this.approvedNotSent().map(j => j.id)), full = new Set(this.full().map(f => f.job_id))
    const turn = (j: Job) => (full.has(j.id) ? 3 : asked.has(j.id) ? 0 : yes.has(j.id) ? 2 : 1), fit = (j: Job) => (j.fit ? FITS.indexOf(j.fit) : 1.5), gaps = (j: Job) => needsOf(j).filter(n => n.must && !n.have).length
    const rows = this.all<Job>(`select * from jobs where stage = 'saved' and hand_over is null order by last_at desc, id desc`).filter(j => mine || asked.has(j.id) || yes.has(j.id)).sort((a, b) => turn(a) - turn(b) || fit(a) - fit(b) || gaps(a) - gaps(b))
    return { rows, total: rows.filter(j => !yes.has(j.id) && !full.has(j.id)).length }
  }
  addedByPerson(): Job[] {
    return this.all(`select * from jobs where stage = 'saved' and fit is null and id in (select job_id from events where kind = 'saved' and who = 'you') order by added_at desc, id desc`)
  }
  private unskip(jobId: number): void {
    const last = this.jobEvents(jobId).findLast(e => e.kind === 'skipped')
    this.run(`update jobs set stage = 'saved' where id = ?`, jobId)
    if (last?.who === 'you') this.run('delete from events where id = ?', last.id)
    else this.addEvent({ job_id: jobId, at: this.stamp(), kind: 'note', text: 'You brought it back', who: 'you' })
  }
  approvedNotSent(): Job[] {
    return this.all(`select * from jobs where stage = 'saved' and id in (select k.job_id from ask_jobs k join asks a on a.id = k.ask_id where a.kind = 'apply' and a.answer = 'Apply')`)
  }
  askReply(a: { job_id: number, draft: string, to?: string }): Ask {
    const job = this.job(a.job_id), owed = this.owedReplies().find(e => e.job_id === job.id), known = owed?.person ?? this.jobEvents(job.id).findLast(e => e.person)?.person, name = (s: string) => s.split(/[,(<]/)[0]!.trim(), to = name(a.to ?? known ?? ''), whom = to.includes('@') && known?.includes(to) ? name(known) : to
    if (!whom) throw new Refusal('Say who the reply goes to.')
    if (a.draft.trim() === '') throw new Refusal('The reply is empty.')
    const ready = this.repliesToSend().find(r => r.job.id === job.id)
    if (ready) throw new Refusal(`They already approved a reply to ${ready.to_whom}: "${ready.answer}"`, 'Send that one, then log_event answered.')
    const open = this.openAsks().find(o => o.kind === 'reply' && o.jobs.some(j => j.id === job.id))
    if (open) { this.run('update asks set draft = ?, to_whom = ?, asked_at = ? where id = ?', a.draft.trim(), whom, this.stamp(), open.id); return this.one<Ask>('select * from asks where id = ?', open.id)! }
    return this.ask({ kind: 'reply', question: `Send this to ${whom.toLowerCase().includes(job.company.toLowerCase()) ? whom : `${whom} at ${job.company}`}?`, why: '', to_whom: whom, draft: a.draft.trim(), jobs: [job.id] })
  }
  nudge(jobId: number, on: boolean): number[] {
    const job = this.job(jobId)
    if (!['talking', 'interviewing', 'offer'].includes(job.stage)) throw new Refusal(`Nobody at ${job.company} has written back, so there is nobody to nudge.`)
    if (on && [...this.owedReplies(), ...this.unsettled()].some(e => e.job_id === jobId)) throw new Refusal(`${job.company} wrote last, so it's your turn, not theirs. Answer them, or say that you did.`)
    this.run(`delete from ask_jobs where job_id = ? and ask_id in (select id from asks where kind = 'nudge')`, jobId)
    this.run(`delete from asks where kind = 'nudge' and id not in (select ask_id from ask_jobs)`)
    if (on) { const a = this.ask({ kind: 'nudge', question: `Nudge ${job.company}?`, why: '', jobs: [jobId] }); this.run(`update asks set answer = 'Yes', answered_at = ? where id = ?`, this.stamp(), a.id) }
    return this.toNudge().map(n => n.job.id)
  }
  toNudge(): { job: Job, person: string | null }[] {
    const drafted = new Set([...this.openAsks().filter(a => a.kind === 'reply').flatMap(a => a.jobs.map(j => j.id)), ...this.repliesToSend().map(r => r.job.id)])
    return this.all<{ job_id: number }>(`select k.job_id from asks a join ask_jobs k on k.ask_id = a.id where a.kind = 'nudge' and not exists (select 1 from events e where e.job_id = k.job_id and e.logged_at >= a.answered_at and e.kind in ('reply', 'answered', 'follow_up', ${[...ENDS].map(k => `'${k}'`).join(', ')})) order by a.answered_at`)
      .filter(r => !drafted.has(r.job_id)).map(r => ({ job: this.job(r.job_id), person: this.jobEvents(r.job_id).findLast(e => e.person)?.person ?? null }))
  }
  sentIt(id: number, words: string): Job {
    const ask = this.openAsks().find(a => a.id === id && a.kind === 'reply')
    if (!ask) throw new Refusal('That reply is already settled.')
    this.answerAsk(id, words)
    return this.log({ job_id: ask.jobs[0]!.id, kind: 'answered', text: `You wrote: ${words.trim()}`, who: 'you' }).job
  }
  repliesToSend(): (Ask & { job: Job })[] {
    return this.all<Ask & { job_id: number }>(`select a.*, k.job_id from asks a join ask_jobs k on k.ask_id = a.id where a.kind = 'reply' and a.answer is not null and not exists (select 1 from events e where e.job_id = k.job_id and e.logged_at >= a.answered_at and e.kind in ('answered', 'follow_up', ${[...ENDS].map(k => `'${k}'`).join(', ')})) order by a.answered_at`).map(a => ({ ...a, job: this.job(a.job_id) }))
  }
  wentOut(at: string): { id: number, at: string }[] {
    return this.all(`select a.id, min(e.logged_at) at from asks a join ask_jobs k on k.ask_id = a.id join events e on e.job_id = k.job_id and e.logged_at >= a.answered_at and e.kind in ('answered', 'follow_up') where a.kind = 'reply' and a.answered_at > ? group by a.id`, at)
  }
  sentUnasked(jobId: number): void {
    const job = this.job(jobId)
    this.ask({ question: `Your agent applied to ${job.company} without asking you.`, why: `${job.role}. Your rules say it asks before each application goes out.`, kind: 'sent_unasked', choices: ['That\'s fine', 'Always ask me first'], jobs: [jobId] })
  }
  toTheRest(id: number): void { this.run('update asks set first = null, first_by = null where id = ?', id) }
  stoppedBy(): Ask[] { return this.all<Ask>('select * from asks where stops = 1 and dropped_at is null order by asked_at') }
  carryOn(id: number): void {
    const a = this.stoppedBy().find(x => x.id === id)
    if (!a) throw new Refusal(`Question #${id} isn't stopping anything.`)
    if (a.answer === null) throw new Refusal(`They haven't answered "${a.question}" yet.`, 'Wait for it, or take the question back with drop if it was settled another way.')
    this.run('update asks set stops = 0 where id = ?', id)
  }
  openAsks(): (Ask & { jobs: Job[] })[] {
    const today = this.today()
    return this.all<Ask>('select * from asks where answered_at is null and dropped_at is null order by asked_at').map(a => ({ ...a, first: a.first_by !== null && a.first_by >= today ? a.first : null, jobs: this.askJobs(a.id) }))
      .sort((a, b) => Number(b.kind === 'reply') - Number(a.kind === 'reply') || Number(b.first !== null) - Number(a.first !== null) || (a.first !== null && b.first !== null ? a.first_by!.localeCompare(b.first_by!) : 0) || b.jobs.length - a.jobs.length || a.asked_at.localeCompare(b.asked_at))
  }
  askJobs(id: number): Job[] { return this.all('select j.* from jobs j join ask_jobs k on k.job_id = j.id where k.ask_id = ?', id) }
  answeredSince(at: string): (Ask & { jobs: Job[] })[] { return this.all<Ask>('select * from asks where answered_at > ? order by answered_at', at).map(a => ({ ...a, jobs: this.askJobs(a.id) })) }
  answerAsk(id: number, answer: string, remember = true): Ask {
    const ask = this.one<Ask>('select * from asks where id = ?', id)
    if (!ask) throw new Refusal(`There is no question #${id}.`)
    if (answer.trim() === '') throw new Refusal('The answer is empty.')
    return inTx(this.db, () => {
      this.run('update asks set answer = ?, answered_at = ?, dropped_at = null where id = ?', answer.trim(), this.stamp(), id)
      if (ask.kind === 'apply') {
        if (answer.trim() === 'Skip') for (const j of this.askJobs(id)) {
          this.addEvent({ job_id: j.id, at: this.stamp(), kind: 'skipped', text: 'You said to skip it', who: 'you' })
          this.run(`update jobs set stage = 'skipped' where id = ? and applied_at is null`, j.id)
        }
      }
      else if (remember && ask.kind === 'question') {
        this.saveAnswer({ question: ask.question, answer: answer.trim(), said_by: 'you', about: this.askIsAbout(ask, answer) })
        const form = ask.on_form ? JSON.parse(ask.on_form) as OnForm : null, box = form === null ? undefined : form.boxes ? form.boxes[answer.trim()] : answer.trim()
        if (form && box !== undefined && fold(form.question) !== fold(ask.question)) this.saveAnswer({ question: form.question, answer: box, said_by: 'you', about: SWORN.test(form.question) ? this.askCompany(ask) : this.askIsAbout(ask, answer) })
      }
      return this.one<Ask>('select * from asks where id = ?', id)!
    })
  }
  private askCompany(ask: Ask): string | null {
    const at = [...new Map(this.askJobs(ask.id).map(j => [j.company_key, j.company])).values()]
    return at.length === 1 ? at[0]! : null
  }
  private askIsAbout(ask: Ask, answer: string): string | null {
    const at = [...new Map(this.askJobs(ask.id).map(j => [j.company_key, j.company])).values()]
    return at.length === 1 && (aboutThem(ask.question, at[0]!) || named(answer, at[0]!)) ? at[0]! : null
  }
  reopenAsk(id: number): void {
    const ask = this.one<Ask>('select * from asks where id = ?', id)
    if (!ask?.answered_at) throw new Refusal('That question has no answer to take back.')
    if (ask.kind === 'reply' && !this.repliesToSend().some(r => r.id === id)) throw new Refusal('That reply has already gone out.')
    inTx(this.db, () => {
      this.run('update asks set answer = null, answered_at = null where id = ?', id)
      if (ask.kind === 'apply') {
        if (ask.answer === 'Skip') for (const j of this.askJobs(id)) if (j.stage === 'skipped') this.unskip(j.id)
      }
      else if (ask.kind === 'question') this.run('delete from answers where question = ? and answer = ? and said_at >= ?', ask.question, ask.answer!, ask.answered_at!)
    })
  }
  addTask(t: { job_id: number, what: string, due?: string, minutes?: number, link?: string }): Task {
    const job = this.job(t.job_id)
    if (t.what.trim() === '') throw new Refusal('Say what they want done.')
    if (!isOpen(job.stage)) throw new Refusal(`${job.company} is marked ${job.stage}, so nothing is owed there.`)
    const clear = t.due?.trim().toLowerCase() === 'none'
    const due = t.due && !clear ? (DAY_ONLY.test(t.due.trim()) ? new Date(parseWhen(addDays(t.due.trim(), 1), this.rules().time_zone).getTime() - 60_000) : parseWhen(t.due, this.rules().time_zone)).toISOString() : null
    const old = this.openTasks().find(x => x.job_id === t.job_id && likeness(x.what, t.what) >= 0.8)
    if (old) { this.run(`update tasks set what = ?, due = ${clear ? '?' : 'coalesce(?, due)'}, minutes = coalesce(?, minutes), link = coalesce(?, link) where id = ?`, t.what.trim(), due, t.minutes ?? null, t.link ?? null, old.id); return this.task(old.id) }
    return this.task(this.run('insert into tasks (job_id, what, due, minutes, link, made_at) values (?,?,?,?,?,?)', t.job_id, t.what.trim(), due, t.minutes ?? null, t.link ?? null, this.stamp()))
  }
  private task(id: number): Task {
    const t = this.one<Task>('select * from tasks where id = ?', id)
    if (!t) throw new Refusal(`There is no task #${id}.`)
    return t
  }
  private ownAfter(was: { text: string | null, own: string | null }, next: string, who: string): string | null {
    if (who === 'you') return JSON.stringify(nowOwn(was.text, next, was.own))
    const lost = droppedOwn(next, was.own)
    if (lost.length) throw new Refusal(`The person wrote these lines in the notes themselves, and yours leave them out: ${lost.map(l => `"${l}"`).join(' ')}. Nothing was changed.`, 'Put their lines in word for word, and fit the rest around them.')
    return was.own
  }
  noteTask(id: number, notes: string, who: string): Task {
    const t = this.task(id)
    if (notes.trim() === '' && who !== 'you') throw new Refusal('The notes are empty.')
    this.run('update tasks set notes = ?, own = ? where id = ?', notes.trim() || null, this.ownAfter({ text: t.notes, own: t.own }, notes, who), id)
    return this.task(id)
  }
  noteJob(id: number, notes: string, who: string): Job {
    const j = this.job(id)
    if (notes.trim() === '' && who !== 'you') throw new Refusal('The notes are empty.')
    this.run('update jobs set notes = ?, own = ? where id = ?', notes.trim() || null, this.ownAfter({ text: j.notes, own: j.own }, notes, who), id)
    return this.job(id)
  }
  /** Every set of notes still ahead of the person: what they are on, and how to write them back. */
  private notesAhead(): { on: string, text: string, save: (text: string, who: string) => unknown }[] {
    const now = this.now().toISOString()
    return [
      ...this.meetings(now, '9').filter(m => m.state === 'booked').map(m => ({ on: `meeting #${m.id}, ${m.title}`, text: m.prep, save: (prep: string, who: string) => this.changeMeeting(m.id, { prep, who }) })),
      ...this.openTasks().map(t => ({ on: `task #${t.id}, ${t.what}, ${t.job.company}`, text: t.notes, save: (notes: string, who: string) => this.noteTask(t.id, notes, who) })),
      ...this.allJobs().filter(j => isOpen(j.stage)).map(j => ({ on: `#${j.id} ${j.company}`, text: j.notes, save: (notes: string, who: string) => this.noteJob(j.id, notes, who) })),
    ].flatMap(n => n.text === null ? [] : [{ ...n, text: n.text }])
  }
  /** What was saved about the person beside each open job: why it fits them, and what they have for each thing asked. */
  private fitsAhead(): ReturnType<Hunt['notesAhead']> {
    return this.allJobs().filter(j => isOpen(j.stage)).flatMap((j) => {
      const on = `why it fits, #${j.id} ${j.company}`, have = (i: number, text: string): unknown => this.run('update jobs set needs = ? where id = ?', JSON.stringify(needsOf(this.job(j.id)).map((n, k) => (k === i ? { ...n, have: text.trim() || null } : n))), j.id)
      return [...(j.fit_why ? [{ on, text: j.fit_why, save: (text: string) => this.run('update jobs set fit_why = ? where id = ?', text.trim() || null, j.id) }] : []), ...needsOf(j).flatMap((n, i) => (n.have ? [{ on, text: n.have, save: (text: string) => have(i, text) }] : []))]
    })
  }
  /** Puts one sentence right everywhere it was written about the person: notes still ahead, and why a job fits. A line the person wrote is theirs and stays. */
  fixNotes(wrong: string, right: string, who: string): { fixed: string[], theirs: string[], close: { on: string, line: string }[], answers: string[], resume: boolean } {
    const bad = wrong.trim(), good = right.trim(), fixed: string[] = [], theirs: string[] = []
    if (bad.length < 12 || bad.includes('\n')) throw new Refusal('Give the whole sentence that is wrong, on one line, copied from the notes.')
    if (bad === good) throw new Refusal('The right words are the same as the wrong ones.')
    const everywhere = () => [...this.notesAhead(), ...this.fitsAhead()]
    for (const n of everywhere().filter(x => x.text.includes(bad))) {
      try { n.save(n.text.split(bad).join(good), who); fixed.push(n.on) } catch (e) { if (!(e instanceof Refusal)) throw e; theirs.push(n.on) }
    }
    const close = everywhere().flatMap(n => n.text.split('\n').map(l => l.replace(/^\s*[-*•]\s+/, '').trim()).filter(l => !l.includes(bad) && !(good && l.includes(good)) && likeness(l, bad) >= 0.6).map(line => ({ on: n.on, line })))
    const places = (line: string): string[] => [...new Set(close.filter(c => c.line === line).map(c => c.on))]
    return { fixed: [...new Set(fixed)], theirs, close: [...new Set(close.map(c => c.line))].map(line => ({ line, at: places(line) })).map(({ line, at }) => ({ on: at.length === 1 ? at[0]! : `${at[0]} and ${at.length - 1} more`, line })), answers: this.answers().filter(x => x.answer.includes(bad)).map(x => `"${x.question}"`), resume: this.resume()?.text.includes(bad) ?? false }
  }
  private notesBack(m: Meeting): void {
    if (m.job_id !== null && m.prep !== null && this.job(m.job_id).notes === null) this.run('update jobs set notes = ?, own = ? where id = ?', m.prep, m.own, m.job_id)
  }
  openTasks(): (Task & { job: Job })[] {
    return this.all<Task>('select * from tasks where done_at is null and dropped_at is null order by due is null, due, id').map(t => ({ ...t, job: this.job(t.job_id) })).filter(t => isOpen(t.job.stage))
  }
  settleTask(id: number, how: 'done' | 'dropped' | 'open', who: string): Task {
    const t = this.task(id), now = this.stamp()
    return inTx(this.db, () => {
      if (how === 'done' && t.done_at === null) this.addEvent({ job_id: t.job_id, at: now, kind: 'note', text: `Done: ${t.what}`, who })
      if (how === 'open' && t.done_at !== null) this.run(`delete from events where job_id = ? and kind = 'note' and at = ? and text = ?`, t.job_id, t.done_at, `Done: ${t.what}`)
      this.run('update tasks set done_at = ?, dropped_at = ? where id = ?', how === 'done' ? t.done_at ?? now : null, how === 'dropped' ? now : null, id)
      return this.task(id)
    })
  }
  saidSince(a: Ask): Answer[] { return a.kind === 'question' ? this.answersFor(this.askJobs(a.id)[0]?.company ?? null).filter(x => x.said_at > a.asked_at && partOf(a.question, x.question)) : [] }
  dropAsk(id: number): void { this.run('update asks set dropped_at = ? where id = ? and answered_at is null', this.stamp(), id) }

  answers(): Answer[] { return this.all('select * from answers order by question collate nocase') }
  saveAnswer(a: { question: string, answer: string, said_by: string, private?: boolean, about?: string | null, note?: string | null | undefined }): Answer {
    if (a.question.trim() === '' || a.answer.trim() === '') throw new Refusal('An answer needs a question and the words.')
    const about = a.about ?? null, old = this.answers().find(x => likeness(x.question, a.question) === 1 && companyKey(x.about ?? '') === companyKey(about ?? ''))
    const id = old
      ? (this.run('update answers set question = ?, answer = ?, said_by = ?, said_at = ?, private = ?, note = ? where id = ?', a.question.trim(), a.answer.trim(), a.said_by, this.stamp(), a.private === undefined ? old.private : Number(a.private), a.note === undefined ? old.note : a.note?.trim() || null, old.id), old.id)
      : this.run('insert into answers (question, answer, said_by, said_at, private, about, note) values (?,?,?,?,?,?,?)', a.question.trim(), a.answer.trim(), a.said_by, this.stamp(), Number(a.private ?? false), about, a.note?.trim() || null)
    return this.one<Answer>('select * from answers where id = ?', id)!
  }
  unsureAnswers(): Answer[] { return this.answers().filter(a => a.said_by !== 'you' && a.said_by !== APPROVED_DRAFT) }
  confirmAnswers(ids: number[]): void { for (const id of ids) this.run(`update answers set said_by = 'you', said_at = ? where id = ?`, this.stamp(), id) }
  forgetAnswer(id: number): void { this.run('delete from answers where id = ?', id) }
  answersFor(company: string | null): Answer[] { return this.answers().filter(a => a.about === null || (company !== null && companyKey(a.about) === companyKey(company))) }
  findAnswers(question: string, atLeast = 0.34, limit = 3, among = this.answers()): (Answer & { match: number })[] {
    return among.filter(a => !otherQuestion(question, a.question, true)).map(a => ({ ...a, match: likeness(a.question, question) })).filter(a => a.match >= atLeast).sort((a, b) => b.match - a.match).slice(0, limit)
  }

  meetings(from: string, to: string): Meeting[] { return this.all(`select * from meetings where ends > ? and starts < ? order by starts`, from, to) }
  /** The meeting as their calendar shows it: with early_start, an odd start moves back to the :00 or :30 before, and the title keeps the real time. */
  forCalendar(m: Meeting): Meeting {
    const zone = this.rules().time_zone, at = new Date(m.starts), off = Number(localTime(at, zone).slice(3)) % 30
    if (!this.rules().early_start || off === 0) return m
    return { ...m, starts: new Date(at.getTime() - off * 60_000).toISOString(), title: `${m.title} (starts ${twelve(localTime(at, zone))})` }
  }
  meeting(id: number): Meeting {
    const m = this.one<Meeting>('select * from meetings where id = ?', id)
    if (!m) throw new Refusal(`There is no meeting #${id}.`)
    return m
  }
  private offered(loose: 0 | 1): Hold[] { return this.all(`select * from holds where state = 'offered' and loose = ? and ends > ? order by starts`, loose, this.stamp()) }
  holds(): Hold[] { return this.offered(0) }
  looseOffers(): Hold[] { return this.offered(1) }
  busy(from: string, to: string): Busy[] {
    const copies = new Set(this.all<Meeting>("select * from meetings where state = 'booked'").map(m => `${fold(m.title)} ${m.starts}`))
    return this.all<Busy>('select * from busy where ends > ? and starts < ? order by starts', from, to).filter(b => !copies.has(`${fold(b.title)} ${b.starts}`))
  }
  addedByHand(id: number): Meeting { this.run('update meetings set by_hand = ? where id = ?', this.meeting(id).starts, id); return this.meeting(id) }
  setBusy(cal: string, rows: Omit<Busy, 'cal'>[]): void {
    inTx(this.db, () => {
      this.run('delete from busy where cal = ?', cal)
      const put = this.db.prepare('insert or replace into busy (cal, uid, starts, ends, title, all_day) values (?,?,?,?,?,?)')
      for (const r of rows) put.run(cal, r.uid, r.starts, r.ends, r.title, r.all_day)
    })
  }
  dropBusy(cal: string): void { this.run('delete from busy where cal = ?', cal) }

  private taken(from: string, to: string, not: { meeting?: number, job?: number | null } = {}): { starts: string, ends: string, gap: number, why: string }[] {
    const { gap_minutes: gap, time_zone: zone } = this.rules(), ours = new Set(this.all<{ uid: string }>('select uid from meetings').map(m => m.uid)), a = addIso(from, -1), b = addIso(to, 1)
    return [
      ...this.meetings(a, b).filter(m => m.state === 'booked' && m.id !== not.meeting).map(m => ({ ...m, gap: Math.max(gap, m.travel ?? 0), why: `${m.title}, ${sayWhen(m.starts, zone)}` })),
      ...this.holds().filter(h => !(not.job && h.job_id === not.job)).map(h => ({ ...h, gap, why: `${sayWhen(h.starts, zone)} was offered to ${h.person}` })),
      ...this.busy(a, b).filter(x => !ours.has(x.uid) && !x.all_day).map(x => ({ ...x, gap: 0, why: `"${x.title}" on the calendar, ${sayWhen(x.starts, zone)}` })),
    ]
  }
  clashes(starts: string, ends: string, not: { meeting?: number, job?: number | null, travel?: number | null } = {}): string[] {
    const room = (not.travel ?? 0) * 60_000, from = new Date(Date.parse(starts) - room).toISOString(), to = new Date(Date.parse(ends) + room).toISOString()
    return this.taken(from, to, not).filter(t => overlaps(t, starts, ends, t.gap) || overlaps(t, from, to)).map(t => t.why)
  }
  private popUps(m: { starts: string, link: string | null, travel: number | null }): string {
    const rules = this.rules(), zone = rules.time_zone
    if (!goThere(m)) return JSON.stringify(rules.alerts)
    const evening = (Date.parse(m.starts) - wallToUtc(addDays(localDate(new Date(m.starts), zone), -1), '19:00', zone).getTime()) / 60_000
    return JSON.stringify([evening, ...(m.travel === null ? [120] : [m.travel + 40, m.travel + 10])])
  }

  freeTimes(q: { minutes: number, from?: string, to?: string, limit?: number }): { starts: string, ends: string }[] {
    const rules = this.rules(), zone = rules.time_zone, now = this.clock()
    const first = q.from ? parseWhen(q.from, zone) : new Date(now.getTime() + 60 * 60_000)
    const last = q.to ? (/^\d{4}-\d{2}-\d{2}$/.test(q.to.trim()) ? parseWhen(addDays(q.to.trim(), 1), zone) : parseWhen(q.to, zone)) : new Date(now.getTime() + 8 * 86_400_000)
    const unsaid = this.endsGuessed(), out: { starts: string, ends: string }[] = [], taken = this.taken(first.toISOString(), last.toISOString())
    for (let day = localDate(first, zone); day <= localDate(last, zone) && out.length < (q.limit ?? 40); day = addDays(day, 1)) {
      const hours = hoursOn(rules, day), sure = hours && !unsaid.some(e => e.startsWith(DAY_KEYS[weekday(day)]!)) ? stretches(hours) : hours?.also ? [hours.also] : []
      for (const open of sure) {
        const close = wallToUtc(day, open.until, zone).getTime()
        for (let t = wallToUtc(day, open.from, zone).getTime(); t + q.minutes * 60_000 <= close && out.length < (q.limit ?? 40); t += rules.start_on * 60_000) {
          if (t < first.getTime() || t <= now.getTime() || t + q.minutes * 60_000 > last.getTime()) continue
          const starts = new Date(t).toISOString(), ends = new Date(t + q.minutes * 60_000).toISOString()
          if (!taken.some(x => overlaps(x, starts, ends, x.gap))) out.push({ starts, ends })
        }
      }
    }
    return out
  }

  holdTimes(h: { person: string, job_id?: number, slots: { starts: string, minutes: number }[] }): Hold[] {
    if (h.job_id !== undefined) this.job(h.job_id)
    const zone = this.rules().time_zone, ends = this.endsGuessed(), inAlso = (r: { starts: string, ends: string }) => { const day = localDate(new Date(r.starts), zone), also = hoursOn(this.rules(), day)?.also; return !!also && new Date(r.starts) >= wallToUtc(day, also.from, zone) && new Date(r.ends) <= wallToUtc(day, also.until, zone) }
    const rows = h.slots.map(s => { const at = parseWhen(s.starts, zone); return { starts: at.toISOString(), ends: new Date(at.getTime() + s.minutes * 60_000).toISOString() } })
    for (const r of rows) {
      if (!inAlso(r) && ends.some(e => e.startsWith(DAY_KEYS[weekday(localDate(new Date(r.starts), zone))]!))) throw new Refusal(`Nobody has said ${this.hoursUnsaid()}, so ${sayWhen(r.starts, zone)} can't be offered yet. Nothing was held.`, 'Ask them, save it with rules, hours, then hold these.')
      const why = [...this.outsideHours(r.starts, r.ends), ...this.clashes(r.starts, r.ends, { job: h.job_id ?? null })]
      if (why.length) throw new Refusal(`${sayWhen(r.starts, zone)} can't be offered: ${why.join('; ')}. Nothing was held.`)
    }
    return inTx(this.db, () => rows.map((r) => {
      const id = this.run(`insert into holds (job_id, person, starts, ends, made_at, state) values (?,?,?,?,?,'offered')`, h.job_id ?? null, h.person, r.starts, r.ends, this.stamp())
      return this.one<Hold>('select * from holds where id = ?', id)!
    }))
  }
  offerLoosely(h: { person: string, job_id?: number, between: { from: string, until: string }[] }): { offers: Hold[], taken: string[] } {
    if (h.job_id !== undefined) this.job(h.job_id)
    const zone = this.rules().time_zone, rows = h.between.map(b => ({ starts: parseWhen(b.from, zone).toISOString(), ends: parseWhen(b.until, zone).toISOString() }))
    for (const r of rows) {
      if (r.ends <= r.starts || localDate(new Date(r.starts), zone) !== localDate(new Date(r.ends), zone)) throw new Refusal(`${sayWhen(r.starts, zone)} to ${sayWhen(r.ends, zone)} isn't one stretch of one day.`, 'Give each day its own from and until.')
      const why = this.outsideHours(r.starts, r.ends)
      if (why.length) throw new Refusal(`${sayWhen(r.starts, zone)} to ${sayWhen(r.ends, zone)} can't be offered: ${why.join('; ')}. Nothing was written down.`)
    }
    const offers = inTx(this.db, () => rows.map(r => this.one<Hold>('select * from holds where id = ?', this.run(`insert into holds (job_id, person, starts, ends, made_at, state, loose) values (?,?,?,?,?,'offered',1)`, h.job_id ?? null, h.person, r.starts, r.ends, this.stamp()))!))
    return { offers, taken: rows.flatMap(r => this.clashes(r.starts, r.ends, { job: h.job_id ?? null })) }
  }
  releaseHolds(q: { ids?: number[], job_id?: number, person?: string }): number {
    const gone = [...this.holds(), ...this.looseOffers()].filter(h => q.ids?.includes(h.id) || (q.job_id !== undefined && h.job_id === q.job_id) || (q.person !== undefined && h.person.toLowerCase() === q.person.toLowerCase()))
    for (const h of gone) this.run(`update holds set state = 'released' where id = ?`, h.id)
    return gone.length
  }

  outsideHours(starts: string, ends: string): string[] {
    const rules = this.rules(), zone = rules.time_zone, day = localDate(new Date(starts), zone), open = hoursOn(rules, day)
    const name = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(day)]!
    if (rules.days_off.includes(day)) return [`${day} is a day off`]
    if (!open) return [`${name} is not a day they take interviews`]
    const all = stretches(open), out: string[] = []
    if (all.some(h => new Date(starts) >= wallToUtc(day, h.from, zone) && new Date(ends) <= wallToUtc(day, h.until, zone))) return out
    if (all.length > 1) return [`it doesn't fit in ${all.map(h => `${h.from} to ${h.until}`).join(' or ')}, when they take interviews on a ${name}`]
    if (new Date(starts) < wallToUtc(day, open.from, zone)) out.push(`it starts before ${open.from}, the earliest they take interviews on a ${name}`)
    if (new Date(ends) > wallToUtc(day, open.until, zone)) out.push(`it ends after ${open.until}, when they're done on a ${name}`)
    return out
  }

  book(b: { title: string, starts: string, minutes: number, who: string, job_id?: number, kind?: string, link?: string, travel?: number, with_whom?: string, prep?: string, not_confirmed?: string, anyway?: string }): Meeting {
    const rules = this.rules(), zone = rules.time_zone
    if (b.job_id !== undefined) this.job(b.job_id)
    const at = parseWhen(b.starts, zone), starts = at.toISOString(), ends = new Date(at.getTime() + b.minutes * 60_000).toISOString()
    const past = ends <= this.stamp()
    if (at.getTime() < this.clock().getTime() - 60 * 86_400_000) throw new Refusal(`${sayWhen(starts, zone)} is more than two months ago.`, 'If they talked, log_event interviewed with that date.')
    if (past && this.jobEvents(b.job_id ?? -1).some(e => e.kind === 'interviewed' && Math.abs(Date.parse(e.at) - at.getTime()) < 36 * 3_600_000)) throw new Refusal('An interview is already logged there around that time.', 'If nobody knows whether it happened, take that entry back first.')
    const why = past ? [] : [...this.outsideHours(starts, ends), ...this.clashes(starts, ends, { job: b.job_id ?? null, travel: b.travel ?? null })]
    if (why.length && !b.anyway) throw new Refusal(`${sayWhen(starts, zone)} doesn't work: ${why.join('; ')}. Nothing was booked.`, 'If the person says yes to it anyway, book again with said set to their words.')
    const job = b.job_id === undefined || past ? null : this.job(b.job_id), prep = b.prep?.trim() || job?.notes || null, own = b.prep?.trim() ? this.ownAfter({ text: job?.notes ?? null, own: job?.own ?? null }, b.prep, b.who) : job?.own ?? null
    return inTx(this.db, () => {
      const id = this.run(`insert into meetings (uid, job_id, title, kind, starts, ends, link, with_whom, prep, own, alerts, not_confirmed, travel, state, made_at, cal_state) values (?,?,?,?,?,?,?,?,?,?,?,?,?,'booked',?,'${past ? 'none' : 'pending'}')`,
        `${randomUUID()}@job-hunter-mcp`, b.job_id ?? null, b.title.trim(), b.kind ?? 'interview', starts, ends, b.link ?? null, b.with_whom ?? null, prep, own, this.popUps({ starts, link: b.link ?? null, travel: b.travel ?? null }), past ? null : b.not_confirmed?.trim() || null, b.travel ?? null, this.stamp())
      if (b.job_id !== undefined) {
        if (!past) this.run('update jobs set notes = null, own = null where id = ?', b.job_id)
        this.addEvent({ job_id: b.job_id, at: past ? starts : this.stamp(), kind: past ? 'note' : 'booked', text: `${b.title.trim()}, ${past ? `was due ${sayWhen(starts, zone)}. Nobody has said whether it happened` : sayWhen(starts, zone)}${!past && b.not_confirmed?.trim() ? `. They haven't confirmed that time: ${b.not_confirmed.trim()}` : ''}${b.anyway && why.length ? `. You were asked first, and said: "${b.anyway}"` : ''}`, who: b.who, ...(b.with_whom ? { person: b.with_whom } : {}) })
        if (!past) for (const h of [...this.holds(), ...this.looseOffers()]) if (h.job_id === b.job_id) this.run('update holds set state = ? where id = ?', overlaps(h, starts, ends) ? 'taken' : 'released', h.id)
        this.run('update events set answered_at = ? where job_id = ? and needs_reply = 1 and answered_at is null and at <= ?', this.stamp(), b.job_id, past ? starts : this.stamp())
        const job = this.job(b.job_id)
        if (past) { if (DEPTH[job.stage] < DEPTH.talking) this.run(`update jobs set stage = 'talking' where id = ?`, b.job_id) }
        else if (DEPTH[job.stage] < 3 || DEPTH[job.stage] === 9) this.run(`update jobs set stage = 'interviewing' where id = ?`, b.job_id)
      }
      return this.meeting(id)
    })
  }

  changeMeeting(id: number, c: { title?: string, starts?: string, minutes?: number, link?: string, travel?: number, with_whom?: string, prep?: string, not_confirmed?: string, anyway?: string, who: string }): Meeting {
    const m = this.meeting(id), zone = this.rules().time_zone
    if (m.state === 'cancelled') throw new Refusal(`Meeting #${id} was cancelled. Book a new one.`)
    const length = new Date(m.ends).getTime() - new Date(m.starts).getTime()
    const starts = c.starts ? parseWhen(c.starts, zone).toISOString() : m.starts
    const ends = new Date(new Date(starts).getTime() + (c.minutes ? c.minutes * 60_000 : length)).toISOString()
    const moved = starts !== m.starts || ends !== m.ends, link = c.link ?? m.link, travel = c.travel ?? (link !== m.link && !goThere({ link, travel: null }) ? null : m.travel)
    const alerts = starts !== m.starts || link !== m.link || travel !== m.travel ? this.popUps({ starts, link, travel }) : m.alerts
    if (moved && !c.anyway) {
      const why = [...this.outsideHours(starts, ends), ...this.clashes(starts, ends, { meeting: id, job: m.job_id, travel })]
      if (why.length) throw new Refusal(`${sayWhen(starts, zone)} doesn't work: ${why.join('; ')}. The meeting stays at ${sayWhen(m.starts, zone)}.`, 'If the person says yes to it anyway, try again with said set to their words.')
    }
    const doubt = c.not_confirmed !== undefined ? c.not_confirmed.trim() || null : c.starts ? null : m.not_confirmed
    const own = c.prep === undefined ? m.own : this.ownAfter({ text: m.prep, own: m.own }, c.prep, c.who)
    return inTx(this.db, () => {
      this.run(`update meetings set title = ?, starts = ?, ends = ?, link = ?, with_whom = ?, prep = ?, own = ?, not_confirmed = ?, travel = ?, alerts = ?, state = 'booked', cal_state = 'pending' where id = ?`,
        c.title ?? m.title, starts, ends, link, c.with_whom ?? m.with_whom, c.prep ?? m.prep, own, doubt, travel, alerts, id)
      if (moved && m.job_id !== null) this.addEvent({ job_id: m.job_id, at: this.stamp(), kind: 'moved', text: `${c.title ?? m.title} moved from ${sayWhen(m.starts, zone)} to ${sayWhen(starts, zone)}`, who: c.who })
      else if (m.not_confirmed && !doubt && m.job_id !== null) this.addEvent({ job_id: m.job_id, at: this.stamp(), kind: 'note', text: `${c.title ?? m.title}: they confirmed ${sayWhen(starts, zone)}`, who: c.who })
      return this.meeting(id)
    })
  }
  reschedule(id: number, who: string): { meeting: Meeting, holds: Hold[], reply: Ask, say: (at: string) => string } {
    const m = this.meeting(id), rules = this.rules(), zone = rules.time_zone, say = (at: string) => sayWhen(at, zone)
    if (m.job_id === null) throw new Refusal(`Meeting #${id} isn't for a job, so there is nobody to ask.`)
    if (m.state === 'cancelled' || m.state === 'done') throw new Refusal(`Meeting #${id} is ${m.state}, so there is nothing to move.`)
    const minutes = Math.round((Date.parse(m.ends) - Date.parse(m.starts)) / 60_000), from = addDays(localDate(this.clock(), zone), 1), theirDay = localDate(new Date(m.starts), zone), picked: { starts: string, ends: string }[] = []
    for (const s of this.freeTimes({ minutes, from, to: addDays(from, RESCHEDULE_DAYS), limit: 5000 })) {
      if (picked.length === RESCHEDULE_OFFERS) break
      const day = localDate(new Date(s.starts), zone)
      if (day !== theirDay && !picked.some(p => localDate(new Date(p.starts), zone) === day)) picked.push(s)
    }
    if (!picked.length) throw new Refusal(`No free time in your interview hours in the next ${RESCHEDULE_DAYS} days, so nothing was asked. Open more hours on the calendar page, then press it again.`)
    const person = m.with_whom?.trim() || this.job(m.job_id).company, first = /^\p{Lu}[\p{L}'-]+/u.exec(m.with_whom?.trim() ?? '')?.[0], missed = m.state === 'missed' || m.ends <= this.stamp()
    const times = picked.map(p => `- ${say(p.starts)}`).join('\n'), signed = rules.name.trim() ? `\n\n${rules.name.trim()}` : ''
    const text = missed
      ? `Hi${first ? ` ${first}` : ''}, I'm sorry I missed our call on ${sayDay(m.starts, zone)}. Could we try again? I'm free at any of these times:\n${times}\nIf none of those suit you, tell me a time that does.${signed}`
      : `Hi${first ? ` ${first}` : ''}, could we move our call on ${say(m.starts)}? I'm free at any of these times:\n${times}\nSorry for the change, and thank you.${signed}`
    const holds = this.holdTimes({ person, job_id: m.job_id, slots: picked.map(p => ({ starts: p.starts, minutes })) })
    if (missed) { if (m.state !== 'missed') this.finishMeeting(id, 'missed', `${m.title} missed; asked ${person} to move it`, who) }
    else this.cancelMeeting(id, `asked ${person} to move it`, who)
    const ask = this.ask({ question: `Ask ${person} to move ${m.title}`, why: `${who === 'you' ? 'You pressed Reschedule' : 'You asked your agent to move it'}. These times are held for them until they pick one.`, kind: 'reply', to_whom: person, draft: text, jobs: [m.job_id] })
    return { meeting: this.meeting(id), holds, reply: this.answerAsk(ask.id, text), say }
  }
  cancelMeeting(id: number, why: string, who: string): Meeting {
    const m = this.meeting(id)
    if (m.state === 'cancelled') return m
    return inTx(this.db, () => {
      this.run(`update meetings set state = 'cancelled', cal_state = 'pending', outcome = ? where id = ?`, why, id)
      this.notesBack(m)
      if (m.job_id !== null) this.addEvent({ job_id: m.job_id, at: this.stamp(), kind: 'cancelled', text: `${m.title} cancelled: ${why}`, who })
      return this.meeting(id)
    })
  }
  asked(): { company: string, title: string, at: string, asked: string, job_id: number | null }[] {
    return this.all(`select coalesce(j.company, m.title) company, m.title, m.ends at, m.asked, m.job_id from meetings m left join jobs j on j.id = m.job_id where m.asked is not null order by m.ends desc limit 12`)
  }
  theyAsked(jobId: number, asked: string): Meeting {
    const job = this.job(jobId), talk = this.jobEvents(jobId).findLast(e => e.kind === 'interviewed')
    if (asked.trim() === '') throw new Refusal('Say what they asked.')
    if (!talk) throw new Refusal(`Nothing says you have talked to ${job.company} yet.`)
    const held = this.jobMeetings(jobId).findLast(m => m.state === 'done')
    const id = held?.id ?? this.run(`insert into meetings (uid, job_id, title, kind, starts, ends, with_whom, alerts, state, made_at, cal_state, outcome) values (?,?,?,'call',?,?,?,'[]','done',?,'none',?)`,
      `${randomUUID()}@job-hunter-mcp`, jobId, `${job.company}, call`, new Date(Date.parse(talk.at) - 30 * 60_000).toISOString(), talk.at, talk.person, this.stamp(), talk.text)
    this.run('update meetings set asked = ? where id = ?', held?.asked ? `${held.asked}\n${asked.trim()}` : asked.trim(), id)
    return this.meeting(id)
  }
  finishMeeting(id: number, how: 'done' | 'missed', text: string, who: string, asked = '', hearBy = ''): Meeting {
    const m = this.meeting(id)
    if (new Date(m.starts) > this.clock()) throw new Refusal(`${m.title} hasn't started yet.`)
    if (m.state === 'done' && how === 'done' && asked.trim()) {
      return inTx(this.db, () => {
        if (hearBy && m.job_id !== null) this.hearBy(m.job_id, hearBy, m.ends)
        this.run('update meetings set asked = ? where id = ?', asked.trim(), id)
        if (m.job_id !== null) this.addEvent({ job_id: m.job_id, at: this.stamp(), kind: 'note', text: `They asked: ${asked.trim()}`, who })
        return this.meeting(id)
      })
    }
    return inTx(this.db, () => {
      this.run('update meetings set state = ?, outcome = ?, asked = ? where id = ?', how, text, asked.trim() || null, id)
      if (how === 'missed') this.notesBack(m)
      else if (m.job_id !== null) this.run('update jobs set stage = ? where id = ?', step(this.job(m.job_id).stage, 'interviewed'), m.job_id)
      if (m.job_id !== null) this.addEvent({ job_id: m.job_id, at: how === 'done' ? m.ends < this.stamp() ? m.ends : this.stamp() : this.stamp(), kind: how === 'done' ? 'interviewed' : 'missed', text: asked.trim() ? `${text}\nThey asked:\n${asked.trim()}` : text, who })
      if (hearBy && m.job_id !== null) this.hearBy(m.job_id, hearBy, m.ends)
      return this.meeting(id)
    })
  }
  unfinishedMeetings(): Meeting[] { return this.all(`select * from meetings where state = 'booked' and ends < ? order by starts`, this.stamp()) }
  pendingForCalendar(): Meeting[] { return this.all(`select * from meetings where cal_state in ('pending','error') and (ends > ? or state = 'cancelled') order by starts`, this.stamp()) }
  setCal(id: number, state: Meeting['cal_state'], ref: string | null, error: string | null = null): void { this.run('update meetings set cal_state = ?, cal_ref = ?, cal_error = ? where id = ?', state, ref, error, id) }
  calendarMoved(id: number, starts: string, ends: string): void {
    const m = this.meeting(id), zone = this.rules().time_zone
    this.run('update meetings set starts = ?, ends = ? where id = ?', starts, ends, id)
    if (m.job_id !== null) this.addEvent({ job_id: m.job_id, at: this.stamp(), kind: 'moved', text: `${m.title} was moved on the calendar, from ${sayWhen(m.starts, zone)} to ${sayWhen(starts, zone)}`, who: 'calendar' })
  }
  calendarRemoved(id: number): void {
    const m = this.meeting(id)
    this.run(`update meetings set state = 'cancelled', cal_state = 'synced', outcome = 'Deleted from the calendar' where id = ?`, id)
    this.notesBack(m)
    if (m.job_id !== null) this.addEvent({ job_id: m.job_id, at: this.stamp(), kind: 'cancelled', text: `${m.title} was deleted from the calendar`, who: 'calendar' })
  }

  owedReplies(): (HuntEvent & { job: Job })[] {
    return this.all<HuntEvent>('select * from events where needs_reply = 1 and answered_at is null and job_id is not null order by at').map(e => ({ ...e, job: this.job(e.job_id!) }))
  }
  unsettled(): (HuntEvent & { job: Job })[] {
    const ours = `('answered', 'follow_up', 'interviewed', 'booked', 'moved', 'cancelled', 'missed')`
    const sending = new Set([...this.repliesToSend().map(r => r.job.id), ...this.openTasks().map(t => t.job.id)])
    return this.all<HuntEvent>(`select e.* from events e join jobs j on j.id = e.job_id where e.kind = 'reply' and e.needs_reply = 0 and e.answered_at is null and j.stage in ('talking', 'interviewing', 'offer')
      and not exists (select 1 from events x where x.job_id = e.job_id and x.id <> e.id and ((x.kind in ${ours} and x.at >= e.at) or (x.kind = 'reply' and (x.at > e.at or (x.at = e.at and x.id > e.id))))) order by e.at desc`).filter(e => !sending.has(e.job_id!)).map(e => ({ ...e, job: this.job(e.job_id!) }))
  }
  settleReply(id: number, how: 'answered' | 'waiting' | 'nothing', who: string): void {
    const e = this.unsettled().find(x => x.id === id)
    if (!e) throw new Refusal('That message is already settled.')
    if (how === 'answered') this.addEvent({ job_id: e.job_id, at: e.at, kind: 'answered', text: 'Answered. The day wasn\'t written down', who })
    else if (how === 'waiting') this.run('update events set needs_reply = 1 where id = ?', id)
    else this.run('update events set answered_at = at where id = ?', id)
  }
  unconfirmed(): Job[] {
    const day = 86_400_000, now = this.clock().getTime(), read = this.mailRead()
    if (read === null) return []
    return this.all<Job>(`select * from jobs j where stage = 'applied' and applied_at < ? and applied_at > ? and not exists (select 1 from events e where e.job_id = j.id and e.kind in ('receipt','reply')) order by applied_at desc`, [new Date(now - day).toISOString(), read].sort()[0]!, new Date(now - 14 * day).toISOString())
      .filter(j => !saysItArrived(j.proof ?? ''))
  }
  recent(limit: number): (HuntEvent & { company: string | null, role: string | null, got_to: GotTo | null })[] {
    return this.all(`select e.*, j.company, j.role, case when e.kind = 'rejected' then (select ${GOT_TO} from jobs where jobs.id = e.job_id) end got_to from events e left join jobs j on j.id = e.job_id where e.kind not in ('receipt', 'note') and e.who <> 'import' order by e.at desc, e.id desc limit ?`, limit)
  }
  countsBy(): Record<Stage, number> {
    const out = Object.fromEntries(STAGES.map(s => [s, 0])) as Record<Stage, number>
    for (const r of this.all<{ stage: Stage, n: number }>('select stage, count(*) n from jobs group by stage')) out[r.stage] = r.n
    return out
  }
  ageDays(iso: string): number { return daysBetween(iso, this.clock()) }
  version(): number { return (this.db.prepare('pragma data_version').get() as { data_version: number }).data_version }
}

const STANDS: Record<Stage, string> = { saved: 'not sent', applied: 'no answer yet', talking: 'they wrote back', interviewing: 'interviewing', offer: 'an offer', accepted: 'accepted', rejected: 'they said no', withdrawn: 'pulled out', closed: 'closed', skipped: 'skipped' }
export const stands = (j: Pick<Job, 'stage'>): string => STANDS[j.stage]
export const LAST_WORD = `update jobs set last_at = coalesce((select max(at) from events e where e.job_id = jobs.id and e.kind not in ('saved', 'note')), (select max(at) from events e where e.job_id = jobs.id), added_at) where id = ?`
const addIso = (iso: string, days: number): string => new Date(new Date(iso).getTime() + days * 86_400_000).toISOString()
