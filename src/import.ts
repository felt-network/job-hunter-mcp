import { z } from 'zod'
import { type AnyKind, FITS, LAST_WORD, needsOf, fitFrom, type Hunt, type NewJob, OPEN_STAGES, STAGES, type Stage } from './hunt.ts'
import { inTx } from './db.ts'
import { companyKey, fold, postingKey, readPay } from './text.ts'

const KINDS = ['applied', 'receipt', 'reply', 'answered', 'follow_up', 'interviewed', 'offer', 'accepted', 'rejected', 'withdrawn', 'closed', 'skipped', 'note', 'saved', 'booked', 'moved', 'cancelled', 'missed'] as const
const iso = z.iso.datetime({ offset: true }).transform(s => new Date(s).toISOString())
const jobShape = z.object({
  company: z.string().min(1), role: z.string().min(1), url: z.url().optional(), source: z.string().optional(), place: z.string().optional(), remote: z.boolean().optional(),
  pay_min: z.number().optional(), pay_max: z.number().optional(), pay_currency: z.string().optional(), pay_per: z.enum(['year', 'hour']).optional(),
  fit: z.union([z.enum(FITS), z.number().transform(fitFrom)]).optional(), fit_why: z.string().optional(), needs: z.array(z.object({ ask: z.string(), have: z.string().nullable(), must: z.boolean(), fresh: z.boolean().optional() })).optional(), description: z.string().optional(), posted: iso.optional(), hear_by: z.iso.date().optional(),
  added_at: iso.optional(), applied_at: iso.optional(), proof: z.string().optional(), stage: z.enum(STAGES),
  events: z.array(z.object({ at: iso, kind: z.enum(KINDS), text: z.string(), person: z.string().optional(), who: z.string().optional(), needs_reply: z.boolean().optional(), settled: z.boolean().optional(), source_ref: z.string().optional() })).optional(),
})
export const fileShape = z.object({ jobs: z.array(jobShape), answers: z.array(z.object({ question: z.string(), answer: z.string(), private: z.boolean().optional(), said_by: z.string().optional() })).optional(), resume: z.object({ text: z.string(), at: iso, by: z.string() }).optional() })
export type ImportFile = z.input<typeof fileShape>
export type ImportReport = { made: number, already: number, answers: number, skipped: string[] }

export function importData(hunt: Hunt, data: ImportFile, who = 'import'): ImportReport {
  const d = fileShape.parse(data), out: ImportReport = { made: 0, already: 0, answers: 0, skipped: [] }
  const now = hunt.now().toISOString()
  inTx(hunt.db, () => {
    const put = hunt.db.prepare(`insert into jobs (company, company_key, role, url, posting_key, source, place, remote, pay_min, pay_max, pay_currency, pay_per, stage, fit, fit_why, description, added_at, applied_at, proof, last_at, posted) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    const event = hunt.db.prepare('insert into events (job_id, at, logged_at, kind, text, who, person, needs_reply, source_ref, answered_at) values (?,?,?,?,?,?,?,?,?,?)')
    const byKey = hunt.db.prepare('select id from jobs where posting_key = ?')
    const twin = hunt.db.prepare('select id from jobs where company_key = ? and lower(role) = lower(?) and coalesce(applied_at, added_at) = ?')
    for (const j of d.jobs) {
      const key = j.url ? postingKey(j.url) : null, added = j.added_at ?? j.applied_at ?? now
      if (key ? byKey.get(key) : twin.get(companyKey(j.company), j.role, j.applied_at ?? added)) { out.already++; continue }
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
      if (j.hear_by) hunt.db.prepare('update jobs set hear_by = ? where id = ?').run(j.hear_by, id)
      out.made++
    }
  })
  if (d.resume && !hunt.resume()) hunt.saveResume(d.resume.text, d.resume.by, d.resume.at)
  for (const a of d.answers ?? []) { hunt.saveAnswer({ question: a.question, answer: a.answer, said_by: a.said_by ?? 'you', ...(a.private === undefined ? {} : { private: a.private }) }); out.answers++ }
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

const COLUMNS: [keyof NewJob | 'applied' | 'status' | 'salary' | 'notes' | 'added', RegExp][] = [
  ['company', /^(company|employer|organi[sz]ation)( name)?$/], ['role', /^(role|title|job title|position|job|job name)$/], ['url', /^(url|link|job url|job link|posting|job posting|apply link)$/],
  ['applied', /^(applied|date applied|applied (on|at|date)|application date|date)$/], ['status', /^(status|stage|list|state|column)$/], ['salary', /^(salary|pay|compensation|comp|salary range)$/],
  ['place', /^(location|place|city)$/], ['source', /^(source|found (on|via|at)|via|site|channel)$/], ['notes', /^(notes?|comments?|description)$/], ['added', /^(added|saved|date (added|saved)|created( at)?)$/], ['fit', /^(fit|score|match|rating|excitement)$/],
]
const STAGE_WORDS: [RegExp, Stage][] = [
  [/accept|hired|signed/, 'accepted'], [/offer/, 'offer'], [/reject|declin|not selected|no longer|unsuccessful|turned down|failed/, 'rejected'], [/withdr/, 'withdrawn'], [/interview|final|onsite|technical|take home|assessment|round/, 'interviewing'],
  [/phone|screen|recruiter|respond|repl|contact|talking/, 'talking'], [/clos|expired|discard|archiv/, 'closed'], [/skip|not interested|pass/, 'skipped'], [/appl|submit|sent|ghost|no response|waiting/, 'applied'], [/saved|wish|bookmark|interested|to apply|evaluat|new|todo|lead/, 'saved'],
]

export function readWhen(text: string): string | null {
  const t = text.trim()
  if (t === '') return null
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T ])/.exec(t)
  if (ymd && t.length <= 10) return new Date(Date.UTC(+ymd[1]!, +ymd[2]! - 1, +ymd[3]!, 12)).toISOString()
  const d = new Date(t)
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000) return null
  return (/\d:\d/.test(t) ? d : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12))).toISOString()
}

const tableRows = (md: string): string[][] => md.split('\n').filter(l => /^\s*\|.*\|\s*$/.test(l) && !/^\s*\|[\s|:-]+\|\s*$/.test(l)).map(l => l.trim().slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|').replace(/\*\*/g, '')))

export function readTable(text: string): { data: ImportFile, skipped: string[], columns: string[] } {
  const rows = /^\s*\|.*\|\s*$/m.test(text) ? tableRows(text) : parseCsv(text)
  const head = rows[0]?.map(h => fold(h)) ?? []
  const at: Partial<Record<typeof COLUMNS[number][0], number>> = {}
  for (const [name, re] of COLUMNS) { const i = head.findIndex((h, n) => re.test(h) && !Object.values(at).includes(n)); if (i >= 0) at[name] = i }
  if (at.company === undefined || at.role === undefined) throw new Error(`I need a column for the company and one for the role. I found: ${head.join(', ') || 'nothing'}.`)
  const jobs: ImportFile['jobs'] = [], skipped: string[] = []
  rows.slice(1).forEach((r, n) => {
    const cell = (k: keyof typeof at) => (at[k] === undefined ? '' : (r[at[k]!] ?? '').trim())
    const link = /\[([^\]]*)\]\((https?:[^)]+)\)/
    const company = cell('company').replace(link, '$1').trim(), role = cell('role').replace(link, '$1').trim()
    if (!company || !role) { skipped.push(`line ${n + 2}: no ${company ? 'role' : 'company'}`); return }
    const rawUrl = cell('url') || [...r].map(c => link.exec(c)?.[2]).find(Boolean) || '', url = /https?:\/\/\S+/.exec(link.exec(rawUrl)?.[2] ?? rawUrl)?.[0]
    const said = fold(cell('status')), applied = readWhen(cell('applied'))
    const stage = STAGE_WORDS.find(([re]) => re.test(said))?.[1] ?? (applied ? 'applied' : 'saved')
    const sent = !['saved', 'skipped', 'closed'].includes(stage) || (stage === 'closed' && applied !== null)
    if (sent && !applied) { skipped.push(`line ${n + 2}: ${company} is marked ${said || 'applied'} but has no date`); return }
    const pay = readPay(cell('salary')), fit = Number(cell('fit').replace(/\/.*$/, '')), scale = /\/5|^[0-5](\.\d)?$/.test(cell('fit')) ? 20 : 1
    const note = cell('notes')
    jobs.push({
      company, role, stage, ...(url && URL.canParse(url) ? { url } : {}), ...(cell('source') ? { source: cell('source') } : {}), ...(cell('place') ? { place: cell('place'), ...(/remote/i.test(cell('place')) ? { remote: true } : {}) } : {}),
      ...(pay ? { pay_min: pay.min, pay_max: pay.max, pay_currency: pay.currency, pay_per: pay.per } : {}), ...(cell('fit') && Number.isFinite(fit) ? { fit: Math.min(100, Math.round(fit * scale)) } : {}),
      ...(sent && applied ? { applied_at: applied } : {}), ...(readWhen(cell('added')) ? { added_at: readWhen(cell('added'))! } : applied ? { added_at: applied } : {}),
      ...(note ? { events: [{ at: applied ?? readWhen(cell('added')) ?? new Date(0).toISOString(), kind: 'note' as const, text: note }] } : {}),
    })
  })
  for (const j of jobs) if (j.events?.[0]?.at === '1970-01-01T00:00:00.000Z') j.events = [{ ...j.events[0], at: new Date().toISOString() }]
  return { data: { jobs }, skipped, columns: Object.keys(at) }
}

export function importText(hunt: Hunt, text: string): ImportReport {
  if (/^\s*\{/.test(text)) return importData(hunt, JSON.parse(text) as ImportFile)
  const t = readTable(text), r = importData(hunt, t.data)
  return { ...r, skipped: t.skipped }
}

const quote = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v), safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
export function exportCsv(hunt: Hunt): string {
  const cols = ['id', 'company', 'role', 'stage', 'applied_at', 'url', 'source', 'place', 'remote', 'pay_min', 'pay_max', 'pay_currency', 'pay_per', 'fit', 'fit_why', 'proof', 'posted', 'added_at', 'last_at'] as const
  return [cols.join(','), ...hunt.allJobs().map(j => cols.map(c => quote(j[c])).join(','))].join('\r\n') + '\r\n'
}
export function exportJson(hunt: Hunt): ImportFile {
  const opt = <T>(v: T | null): T | undefined => v ?? undefined
  return {
    jobs: hunt.allJobs().map(j => ({
      company: j.company, role: j.role, url: opt(j.url), source: opt(j.source), place: opt(j.place), remote: j.remote === null ? undefined : j.remote === 1, pay_min: opt(j.pay_min), pay_max: opt(j.pay_max), pay_currency: opt(j.pay_currency), pay_per: opt(j.pay_per) as 'year' | 'hour' | undefined,
      fit: opt(j.fit), fit_why: opt(j.fit_why), needs: j.needs === null ? undefined : needsOf(j), description: opt(j.description), posted: opt(j.posted), hear_by: opt(j.hear_by), added_at: j.added_at, applied_at: opt(j.applied_at), proof: opt(j.proof), stage: j.stage,
      events: hunt.jobEvents(j.id).map(e => ({ at: e.at, kind: e.kind, text: e.text, person: opt(e.person), who: e.who, needs_reply: e.needs_reply === 1 && e.answered_at === null, settled: e.kind === 'reply' && e.answered_at !== null ? true : undefined, source_ref: opt(e.source_ref) })),
    })),
    answers: hunt.answers().map(a => ({ question: a.question, answer: a.answer, private: a.private === 1, said_by: a.said_by })),
    resume: opt(hunt.resume()),
  }
}
export const isOpen = (s: Stage): boolean => (OPEN_STAGES as readonly string[]).includes(s)
