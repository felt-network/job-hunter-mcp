import { z } from 'zod'
import { type AnyKind, FITS, LAST_WORD, needsOf, fitFrom, type Hunt, OPEN_STAGES, STAGES, type Stage } from './hunt.ts'
import type { Told } from './basics.ts'
import { inTx } from './db.ts'
import type { Contact } from './contacts.ts'
import { companyKey, fold, postingKey, readPay } from './text.ts'

const KINDS = ['applied', 'receipt', 'reply', 'answered', 'follow_up', 'interviewed', 'offer', 'accepted', 'rejected', 'withdrawn', 'closed', 'skipped', 'note', 'saved', 'booked', 'moved', 'cancelled', 'missed'] as const
const iso = z.iso.datetime({ offset: true }).transform(s => new Date(s).toISOString())
const jobShape = z.object({
  company: z.string().min(1), role: z.string().min(1), url: z.url().optional(), source: z.string().optional(), place: z.string().optional(), remote: z.boolean().optional(),
  pay_min: z.number().optional(), pay_max: z.number().optional(), pay_currency: z.string().optional(), pay_per: z.enum(['year', 'hour']).optional(),
  fit: z.union([z.enum(FITS), z.number().transform(fitFrom)]).optional(), fit_why: z.string().optional(), needs: z.array(z.object({ ask: z.string(), have: z.string().nullable(), must: z.boolean(), fresh: z.boolean().optional() })).optional(), description: z.string().optional(), posted: iso.optional(), hear_by: z.iso.date().optional(),
  told: z.array(z.object({ question: z.string(), answer: z.string(), theirs: z.boolean().optional() })).optional(), notes: z.string().optional(), added_at: iso.optional(), applied_at: iso.optional(), proof: z.string().optional(), stage: z.enum(STAGES),
  events: z.array(z.object({ at: iso, kind: z.enum(KINDS), text: z.string(), person: z.string().optional(), who: z.string().optional(), needs_reply: z.boolean().optional(), settled: z.boolean().optional(), source_ref: z.string().optional() })).optional(),
})
export const fileShape = z.object({ jobs: z.array(jobShape), answers: z.array(z.object({ question: z.string(), answer: z.string(), private: z.boolean().optional(), said_by: z.string().optional(), about: z.string().nullish(), note: z.string().optional() })).optional(), resume: z.object({ text: z.string(), at: iso, by: z.string() }).optional() })
export type ImportFile = z.input<typeof fileShape>
export type ImportReport = { made: number, already: number, answers: number, skipped: string[], stages: Partial<Record<Stage, number>> }
class OnlyLooking extends Error {}

export function importData(hunt: Hunt, data: ImportFile, who = 'import', look = false): ImportReport {
  const d = fileShape.parse(data), out: ImportReport = { made: 0, already: 0, answers: 0, skipped: [], stages: {} }
  const now = hunt.now().toISOString()
  const bring = () => inTx(hunt.db, () => {
    const put = hunt.db.prepare(`insert into jobs (company, company_key, role, url, posting_key, source, place, remote, pay_min, pay_max, pay_currency, pay_per, stage, fit, fit_why, description, added_at, applied_at, proof, last_at, posted) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    const event = hunt.db.prepare('insert into events (job_id, at, logged_at, kind, text, who, person, needs_reply, source_ref, answered_at) values (?,?,?,?,?,?,?,?,?,?)')
    const byKey = hunt.db.prepare('select id from jobs where posting_key = ?')
    const twin = hunt.db.prepare('select id from jobs where company_key = ? and lower(role) = lower(?) and (? is null or coalesce(applied_at, added_at) = ?)')
    for (const j of d.jobs) {
      const key = j.url ? postingKey(j.url) : null, added = j.added_at ?? j.applied_at ?? j.events?.[0]?.at ?? now
      if (key ? byKey.get(key) : twin.get(companyKey(j.company), j.role, j.applied_at ?? j.added_at ?? null, j.applied_at ?? added)) { out.already++; continue }
      const events = [...(j.events ?? [])]
      if (j.applied_at && !events.some(e => e.kind === 'applied')) events.push({ at: j.applied_at, kind: 'applied', text: j.proof ?? 'Imported as applied' })
      const ends: AnyKind[] = ['rejected', 'withdrawn', 'closed', 'offer', 'accepted']
      if ((ends as string[]).includes(j.stage) && !events.some(e => e.kind === j.stage)) events.push({ at: events.reduce((a, e) => (e.at > a ? e.at : a), added), kind: j.stage as typeof KINDS[number], text: `Imported as ${j.stage}, date not known` })
      events.sort((a, b) => a.at.localeCompare(b.at))
      const last = events.at(-1)?.at ?? added
      const id = Number(put.run(j.company, companyKey(j.company), j.role, j.url ?? null, key, j.source ?? null, j.place ?? null, j.remote === undefined ? null : Number(j.remote), j.pay_min ?? null, j.pay_max ?? null, j.pay_currency ?? null, j.pay_per ?? null, j.stage, j.fit ?? null, j.fit_why ?? null, j.description ?? null, added, j.applied_at ?? null, j.applied_at ? j.proof ?? 'Imported' : null, last, j.posted ?? null).lastInsertRowid)
      for (const e of events) event.run(id, e.at, e.at, e.kind, e.text, e.who ?? who, e.person ?? null, Number(e.needs_reply ?? false), e.source_ref ?? null, e.settled ? e.at : null)
      hunt.db.prepare(LAST_WORD).run(id)
      if (j.needs?.length) hunt.db.prepare('update jobs set needs = ? where id = ?').run(JSON.stringify(j.needs), id)
      if (j.told?.length) hunt.db.prepare('update jobs set told = ? where id = ?').run(JSON.stringify(j.told), id)
      if (j.notes) hunt.db.prepare('update jobs set notes = ? where id = ?').run(j.notes, id)
      if (j.hear_by) hunt.db.prepare('update jobs set hear_by = ? where id = ?').run(j.hear_by, id)
      out.made++; out.stages[j.stage] = (out.stages[j.stage] ?? 0) + 1
    }
    if (look) throw new OnlyLooking()
  })
  try { bring() } catch (e) { if (e instanceof OnlyLooking) return { ...out, answers: d.answers?.length ?? 0 }; throw e }
  if (d.resume && !hunt.resume()) hunt.saveResume(d.resume.text, d.resume.by, d.resume.at)
  for (const a of d.answers ?? []) { hunt.saveAnswer({ question: a.question, answer: a.answer, said_by: a.said_by ?? 'you', about: a.about ?? null, ...(a.note === undefined ? {} : { note: a.note }), ...(a.private === undefined ? {} : { private: a.private }) }); out.answers++ }
  return out
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [], body = text.replace(/^\uFEFF/, ''), first = body.split('\n', 1)[0]!
  const sep = (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ','
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!
    if (quoted) { if (c === '"') { if (body[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"' && cell === '') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(x => x.trim() !== ''))
}

type Col = 'company' | 'role' | 'url' | 'applied' | 'status' | 'salary' | 'place' | 'source' | 'notes' | 'added' | 'fit'
const COLUMNS: [Col, RegExp, RegExp][] = [
  ['company', /^(company|employer|organi[sz]ation|business)( name)?$/, /\b(company|employer|organi[sz]ation|agency)\b|^(the )?(office|practice|firm|hospital|clinic|school|district|shop|store|restaurant|facility|salon|hotel|site|contractor|workplace|who|where)( name)?$/],
  ['role', /^((job|position|role) )?(role|title|position|job|name)$/, /\b(role|title|position)\b/],
  ['url', /^(url|link|job url|job link|posting|job posting|apply (link|url))$/, /\b(url|link)$/],
  ['applied', /^(applied|date applied|applied (on|at|date)|application date|date (sent|submitted)|submitted( on)?|date)$/, /\b(appl\w*|submi\w*) (date|on|at)\b|\bdate (of )?appl/],
  ['salary', /^(salary|pay|compensation|comp)( range)?$/, /\b(salary|compensation)\b/], ['place', /^(location|place|city)$/, /\blocation\b/],
  ['source', /^(source|found (on|via|at)|via|site|channel|platform|portal|job board|where found)$/, /\b(source|platform)\b/], ['notes', /^(notes?|comments?|description)$/, /\b(notes|comments)\b/],
  ['added', /^(added|saved|date (added|saved)|created( at)?)$/, /\b(added|saved) (on|at|date)\b/], ['fit', /^(fit|score|match|rating|excitement|match score)$/, /\b(match|fit) (score|rating)\b/],
]
const OTHER = /\b(id|size|type|category|website|logo)\b/, STATUS = /\b(status|stage|state|list|column|outcome|decision|result|response)\b/
const YES = /^(y|yes|true|x|✓|✔|✅|☑|done)$/i, NO = /^(n|no|false|none|na|n\/a|-|—|0|❌|☐)$/i
const STAGE_WORDS: [RegExp, Stage][] = [
  [/^not interested|^no interest|^skip|^pass(ed)?( on.*)?$/, 'skipped'], [/^(not|haven t|havent|to|need|needs|want|plan|planning|will|ready|pending|still)( \w+)? (appl|submi|sen[dt])|^apply\w*$|^draft|queued?\b|submi\w* failed|^todo\b|^to do\b/, 'saved'],
  [/\bi (declined|rejected|turned|said no)|(offer|job|role) (declined|rejected|turned down)|(declined|rejected|turned down) (the |an |their )?offer|withdr/, 'withdrawn'],
  [/reject|declin|not (selected|accepted|chosen|hired|proceed|moving|successful)|unsuccessful|turned down|^fail|denied|no offer|no longer (under|being|in) consider/, 'rejected'],
  [/\baccepted|^hired|signed/, 'accepted'], [/offer/, 'offer'], [/no longer available|\bclos(ed|ing)|expired|discard|archiv|position filled|cancell?ed/, 'closed'],
  [/no (response|reply|answer)|awaiting|waiting|haven t heard|ghost|^pending$|review|in progress/, 'applied'],
  [/interview|\bfinal|on ?site|technical|take home|assessment|\bround\b/, 'interviewing'], [/phone|screen|recruiter|respond|response|repl(y|ied)|contact|talking|shortlist/, 'talking'],
  [/appl|submit|\bsent\b|^emailed/, 'applied'], [/saved|wish|bookmark|interested|evaluat|^new$|\bleads?\b/, 'saved'],
]
const FURTHER: Stage[] = ['saved', 'skipped', 'applied', 'talking', 'interviewing', 'closed', 'offer', 'rejected', 'withdrawn', 'accepted']
export const stageOf = (words: string): Stage | null => STAGE_WORDS.find(([re]) => re.test(fold(words)))?.[1] ?? null

const NUMBERS = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?:$|[T ,])/, MONTH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i, DAY = 86_400_000
export function readWhen(text: string, now = new Date(), dayFirst = false): string | null {
  const t = text.trim(), noon = (y: number, m: number, d: number): number | null => { const at = Date.UTC(y, m - 1, d, 12), back = new Date(at); return back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? at : null }
  const recent = (of: (year: number) => number | null): number | null => { const y = now.getUTCFullYear(), at = of(y); return at !== null && at <= now.getTime() + DAY ? at : of(y - 1) }
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t), n = NUMBERS.exec(t)
  let at: number | null = null
  if (ymd) at = noon(+ymd[1]!, +ymd[2]!, +ymd[3]!)
  else if (n) { const [m, d] = dayFirst ? [+n[2]!, +n[1]!] : [+n[1]!, +n[2]!]; at = n[3] ? noon(+n[3] + (n[3].length === 2 ? 2000 : 0), m, d) : recent(y => noon(y, m, d)) }
  else if (/\b\d{4}\b/.test(t) && (MONTH.test(t) || /^\d{4}-\d/.test(t))) { const d = new Date(t); if (!Number.isNaN(d.getTime())) at = /\d:\d/.test(t) ? d.getTime() : noon(d.getFullYear(), d.getMonth() + 1, d.getDate()) }
  else if (MONTH.test(t) && /\d/.test(t)) at = recent((y) => { const d = new Date(`${t.replace(/^[a-z]{3,9},? (?=\d)/i, w => (MONTH.test(w) ? w : ''))} ${y}`); return Number.isNaN(d.getTime()) ? null : noon(y, d.getMonth() + 1, d.getDate()) })
  return at === null || at < Date.UTC(2000, 0) ? null : new Date(at).toISOString()
}
function dayComesFirst(cells: string[], now: Date): boolean {
  const found = cells.map(c => NUMBERS.exec(c.trim())).filter(m => m !== null), ahead = (dayFirst: boolean) => found.filter((m) => { const at = readWhen(m[0], now, dayFirst); return at === null || Date.parse(at) > now.getTime() + DAY }).length
  return ahead(true) < ahead(false) || (ahead(true) === ahead(false) && found.some(m => m[0].includes('.')))
}

const tableRows = (md: string): string[][] => md.split('\n').filter(l => /^\s*\|.*\|\s*$/.test(l) && !/^\s*\|[\s|:-]+\|\s*$/.test(l)).map(l => l.trim().slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|').replace(/\*\*/g, '')))
const heading = (h: string): string => fold(h.replace(/([a-z])([A-Z])/g, '$1 $2'))
function columnsIn(head: string[]): Partial<Record<Col, number>> {
  const at: Partial<Record<Col, number>> = {}, free = (n: number) => !Object.values(at).includes(n)
  for (const way of [1, 2] as const) for (const c of COLUMNS) { if (at[c[0]] !== undefined) continue; const i = head.findIndex((h, n) => free(n) && c[way].test(h) && (way === 1 || !OTHER.test(h))); if (i >= 0) at[c[0]] = i }
  return at
}

type Dates = { day_first: boolean, wrote: string, read: string } | null
export type Table = { data: ImportFile, skipped: string[], columns: string[], undated: number, unknown: [string, number][], dates: Dates }
export function readTable(text: string, now = new Date(), dayFirst?: boolean): Table {
  const all = /^\s*\|.*\|\s*$/m.test(text) ? tableRows(text) : parseCsv(text), heads = all.slice(0, 10).map(r => r.map(heading))
  const top = heads.findIndex((h) => { const c = columnsIn(h); return c.company !== undefined && c.role !== undefined })
  if (top < 0) throw new Error(`I need a column for the company and one for the role. I found: ${heads[0]?.filter(Boolean).join(', ') || 'nothing'}. Rename the one with the employers to Company and the one with the jobs to Role, then try again.`)
  const head = heads[top]!, rows = all.slice(top + 1).filter(r => r.map(heading).join() !== head.join()), at = columnsIn(head)
  const dates = head.flatMap((h, n) => (/\b(date|applied|submitted|added|saved|created)\b/.test(h) || n === at.applied || n === at.added ? [n] : [])), isDates = (n: number) => rows.some(r => readWhen(r[n] ?? '', now) ?? readWhen(r[n] ?? '', now, true))
  const yesNo = (n: number) => { const said = rows.map(r => (r[n] ?? '').trim()).filter(Boolean); return said.length > 0 && said.every(x => YES.test(x) || NO.test(x)) }, tick = head.findIndex((h, n) => /^(i )?(applied|submitted)( yet| yes no| y n)?$/.test(h) && yesNo(n)), ticked = tick < 0 ? undefined : tick
  if (at.applied !== undefined && !isDates(at.applied)) { const other = head.indexOf('date'); if (other >= 0 && isDates(other)) at.applied = other; else if (ticked !== undefined) delete at.applied }
  const status = head.flatMap((h, n) => (STATUS.test(h) && !/\b(date|days?|time)\b/.test(h) && !OTHER.test(h) && !Object.values(at).includes(n) ? [n] : [])), used = new Set([...Object.values(at), ...status, ticked])
  const day = dayFirst ?? dayComesFirst(rows.flatMap(r => dates.map(n => r[n] ?? '')), now), when = (s: string) => { const w = readWhen(s, now, day); return w !== null && Date.parse(w) <= now.getTime() + DAY ? w : null }
  const example = rows.flatMap(r => dates.map(n => (r[n] ?? '').trim())).find((c) => { const m = NUMBERS.exec(c); return m !== null && m[1] !== m[2] && when(c) !== null })
  const jobs: ImportFile['jobs'] = [], skipped: string[] = [], unknown = new Map<string, number>(), link = /\[([^\]]*)\]\((https?:[^)]+)\)/
  let undated = 0
  rows.forEach((r, n) => {
    const cell = (k: Col) => (at[k] === undefined ? '' : (r[at[k]!] ?? '').trim())
    const company = cell('company').replace(link, '$1').trim(), role = cell('role').replace(link, '$1').trim()
    if (!company || !role) { skipped.push(`line ${top + n + 2}: no ${company ? 'role' : 'company'}`); return }
    const rawUrl = cell('url') || [...r].map(c => link.exec(c)?.[2]).find(Boolean) || '', url = /https?:\/\/\S+/.exec(link.exec(rawUrl)?.[2] ?? rawUrl)?.[0]
    const said = status.map(i => (r[i] ?? '').trim()).filter(x => x !== '' && !YES.test(x) && !NO.test(x)), strange = said.filter(x => stageOf(x) === null), sentIt = ticked === undefined ? null : YES.test((r[ticked] ?? '').trim())
    for (const x of strange) unknown.set(x, (unknown.get(x) ?? 0) + 1)
    const applied = when(cell('applied')), added = when(cell('added'))
    const stage = said.map(stageOf).filter(x => x !== null).sort((a, b) => FURTHER.indexOf(b) - FURTHER.indexOf(a))[0] ?? (applied && sentIt !== false || sentIt ? 'applied' : 'saved')
    const sent = !['saved', 'skipped'].includes(stage) && (applied !== null || !['closed', 'withdrawn'].includes(stage)), start = added ?? applied ?? now.toISOString(), heard = applied ?? start
    if (sent && !applied) undated++
    const pay = readPay(cell('salary')), fit = Number(cell('fit').replace(/\/.*$/, '')), scale = /\/5|^[0-5](\.\d)?$/.test(cell('fit')) ? 20 : 1
    const rest = head.flatMap((h, i) => { const v = (r[i] ?? '').trim(); return h === '' || used.has(i) || v === '' || NO.test(v) || /^(id|no|number|index|month|row)$|\bid$/.test(h) ? [] : [`${all[top]![i]!.replace(/_/g, ' ').trim()}: ${v}`] })
    const note = [cell('notes'), ...(sent && !applied ? ['Your file has no date for this one.'] : []), ...strange.map(x => `Status in your file: ${x}`), ...rest].filter(Boolean).join('\n')
    jobs.push({
      company, role, stage, ...(url && URL.canParse(url) ? { url } : {}), ...(cell('source') ? { source: cell('source') } : {}), ...(cell('place') ? { place: cell('place'), ...(/remote/i.test(cell('place')) ? { remote: true } : {}) } : {}),
      ...(pay ? { pay_min: pay.min, pay_max: pay.max, pay_currency: pay.currency, pay_per: pay.per } : {}), ...(cell('fit') && Number.isFinite(fit) ? { fit: Math.min(100, Math.round(fit * scale)) } : {}),
      ...(sent && applied ? { applied_at: applied } : {}), ...(added ?? applied ? { added_at: start } : {}),
      events: [
        ...(stage === 'talking' ? [{ at: heard, kind: 'reply' as const, text: 'Your file says they were in touch, date not known', settled: true }] : stage === 'interviewing' ? [{ at: heard, kind: 'interviewed' as const, text: 'Your file says you interviewed, date not known' }] : []),
        ...(note ? [{ at: heard, kind: 'note' as const, text: note }] : []),
      ],
    })
  })
  return { data: { jobs }, skipped, columns: Object.keys(at), undated, unknown: [...unknown].sort((a, b) => b[1] - a[1]), dates: example ? { day_first: day, wrote: example, read: when(example)! } : null }
}

export type TextReport = ImportReport & Pick<Table, 'undated' | 'unknown' | 'dates'>
export function importText(hunt: Hunt, text: string, o: { look?: boolean | undefined, day_first?: boolean | undefined } = {}): TextReport {
  if (/^\s*\{/.test(text)) return { ...importData(hunt, JSON.parse(text) as ImportFile, 'import', o.look), undated: 0, unknown: [], dates: null }
  const { data, skipped, undated, unknown, dates } = readTable(text, hunt.now(), o.day_first)
  return { ...importData(hunt, data, 'import', o.look), skipped, undated, unknown, dates }
}

const quote = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v), safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
export const contactsCsv = (rows: Contact[]): string => [['Date', 'Employer', 'Job', 'What', 'How', 'Link', 'Employer confirmed it'].join(','), ...rows.map(r => [r.date, r.company, r.role, r.what, r.how, r.url, r.confirmed ? 'Yes' : 'No confirmation saved'].map(quote).join(','))].join('\r\n') + '\r\n'
export function exportCsv(hunt: Hunt): string {
  const cols = ['id', 'company', 'role', 'stage', 'applied_at', 'url', 'source', 'place', 'remote', 'pay_min', 'pay_max', 'pay_currency', 'pay_per', 'fit', 'fit_why', 'proof', 'posted', 'added_at', 'last_at'] as const
  return [cols.join(','), ...hunt.allJobs().map(j => cols.map(c => quote(j[c])).join(','))].join('\r\n') + '\r\n'
}
export function exportJson(hunt: Hunt): ImportFile {
  const opt = <T>(v: T | null): T | undefined => v ?? undefined
  return {
    jobs: hunt.allJobs().map(j => ({
      company: j.company, role: j.role, url: opt(j.url), source: opt(j.source), place: opt(j.place), remote: j.remote === null ? undefined : j.remote === 1, pay_min: opt(j.pay_min), pay_max: opt(j.pay_max), pay_currency: opt(j.pay_currency), pay_per: opt(j.pay_per) as 'year' | 'hour' | undefined,
      fit: opt(j.fit), fit_why: opt(j.fit_why), needs: j.needs === null ? undefined : needsOf(j), description: opt(j.description), posted: opt(j.posted), hear_by: opt(j.hear_by), told: j.told === null ? undefined : JSON.parse(j.told) as Told[], notes: opt(j.notes), added_at: j.added_at, applied_at: opt(j.applied_at), proof: opt(j.proof), stage: j.stage,
      events: hunt.jobEvents(j.id).map(e => ({ at: e.at, kind: e.kind, text: e.text, person: opt(e.person), who: e.who, needs_reply: e.needs_reply === 1 && e.answered_at === null, settled: e.kind === 'reply' && e.answered_at !== null ? true : undefined, source_ref: opt(e.source_ref) })),
    })),
    answers: hunt.answers().map(a => ({ question: a.question, answer: a.answer, private: a.private === 1, said_by: a.said_by, ...(a.note ? { note: a.note } : {}), ...(a.about ? { about: a.about } : {}) })),
    resume: opt(hunt.resume()),
  }
}
export const isOpen = (s: Stage): boolean => (OPEN_STAGES as readonly string[]).includes(s)
