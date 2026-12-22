import { type Fetch, type Listing, onBoard, ownPage, readBoard, readPosting } from './boards.ts'
import { type Hunt, type Job, Refusal } from './hunt.ts'
import { catches, fold, likeness, postingOf } from './text.ts'

type Look = { at: string, seen: boolean, gone: boolean, place: string, was: string, lines: string[], knew: string[] | null }
export type Changed = { job: Job, gone: boolean, lines: string[], place: string | null, was: string, first: boolean }
export type TakenOff = { job_id: number, company: string, role: string, why: string, at: string }
const KEY = 'waiting_looks', OFF = 'taken_off', HOURS = 20, RETRY = 1, AT_ONCE = 25, WHOLE = 1500, KEPT = 7
const looks = (hunt: Hunt): Record<string, Look> => JSON.parse(hunt.setting(KEY) ?? '{}') as Record<string, Look>
const waiting = (hunt: Hunt): Job[] => [...new Map([...hunt.handedOver(), ...hunt.openAsks().flatMap(a => a.jobs.map(j => hunt.job(j.id)))].filter(j => j.stage === 'saved' && j.applied_at === null).map(j => [j.id, j])).values()]
const news = (now: string[], knew: string[]): string[] => now.filter(l => !knew.some(k => fold(k) === fold(l) || likeness(k, l) >= 0.8))
const ANYWHERE = /\b(remote|anywhere|work from home)\b/i, WIDE = /\b(remote|anywhere|work from home|united states|usa?|u s|north america|americas?|time ?zones?|only|hours|or|and)\b/g
const SAYS_REMOTE = /#LI-remote\b|\bremote[- ]first\b|\b(?:fully|100%|completely) remote\b|\bthis (?:is a|role is|position is|job is)(?: \w+)? remote\b/i
const towns = (place: string): string[] => fold(place).replace(WIDE, ' ').split(' ').filter(Boolean)
export const movedFrom = (saved: string, now: string): boolean => (ANYWHERE.test(saved) ? !ANYWHERE.test(now) && towns(now).length > 0 : towns(saved).length > 0 && towns(now).length > 0 && !ANYWHERE.test(now) && !towns(now).some(t => towns(saved).includes(t)))

export const LOOK_PATIENCE = 6_000
export async function lookAgain(hunt: Hunt, get: Fetch = fetch): Promise<void> {
  const all = looks(hunt), now = hunt.now(), ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString(), stale = (j: Job) => (all[j.id]?.at ?? '') < ago(HOURS)
  await Promise.all(waiting(hunt).filter(j => ownPage(j.url) && stale(j)).slice(0, AT_ONCE).map(async (j) => { const url = await onBoard(get, j.url!, j.company); if (url !== j.url) hunt.changeJob(j.id, { url }) }))
  const jobs = waiting(hunt), boards = new Map<string, Promise<Listing[] | null>>()
  const due = jobs.filter(j => j.url !== null && postingOf(j.url) !== null && stale(j)).slice(0, AT_ONCE)
  if (due.length === 0) return
  const on = (ats: Parameters<typeof readBoard>[1], board: string) => { const k = `${ats}/${board}`; if (!boards.has(k)) boards.set(k, readBoard(get, ats, board).catch(() => null)); return boards.get(k)! }
  const read = await Promise.all(due.map(async (j) => { const p = postingOf(j.url!)!, board = await on(p.ats, p.board); return { j, board, l: board?.find(x => x.key === `${p.ats}:${p.id}`) } }))
  for (const { j, board, l } of read) {
    const before: Look = all[j.id] ?? { at: '', seen: false, gone: false, place: '', was: '', lines: [], knew: null }
    if (board === null) { all[j.id] = { ...before, at: ago(HOURS - RETRY) }; continue }
    if (!l) { all[j.id] = { ...before, at: now.toISOString(), gone: true }; continue }
    const lines = catches(l.text ?? ''), told = j.place ?? (j.remote ? 'Remote' : l.place), saved = j.remote && l.remote === false && !ANYWHERE.test(told) ? `${told}, Remote` : told, first = { was: movedFrom(saved, SAYS_REMOTE.test(l.text ?? '') || ANYWHERE.test(l.role) ? `${l.place}, Remote` : l.place) ? saved : l.place, knew: (j.description?.length ?? 0) >= WHOLE ? catches(j.description!) : null }
    all[j.id] = { ...(before.seen ? before : { ...before, ...first }), at: now.toISOString(), seen: true, gone: false, place: l.place, lines }
  }
  const still = new Set(jobs.map(j => String(j.id)))
  hunt.set(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).filter(([id]) => still.has(id)))))
}
const TRIED = 'text_tries', TRIES = 3, TEXTS_AT_ONCE = 12, A_WHOLE_POSTING = 150, PATIENCE = 8_000
export const inTime = async <T>(work: Promise<T>, ms: number): Promise<T | null> => { let t: ReturnType<typeof setTimeout> | undefined; try { return await Promise.race([work, new Promise<null>((r) => { t = setTimeout(() => r(null), ms) })]) } finally { clearTimeout(t) } }
const OFF_PAGE = 'text_off_page'
const offPages = (hunt: Hunt): number[] => JSON.parse(hunt.setting(OFF_PAGE) ?? '[]') as number[]
/** Whether the text kept for a job was read off an ordinary page, so it may hold a footer or another job, and nobody has put the right words in since. */
export const isOffPage = (hunt: Hunt, id: number): boolean => offPages(hunt).includes(id)
export function markOffPage(hunt: Hunt, id: number, on: boolean): void {
  if (isOffPage(hunt, id) !== on) hunt.set(OFF_PAGE, JSON.stringify(on ? [...offPages(hunt), id] : offPages(hunt).filter(x => x !== id)))
}
/** Postings come down, and interview notes are written from them. Fetches the text of open jobs that never had one, those with a person in them first, a few at a time. One that is gone is not asked for again. */
export async function keepTexts(hunt: Hunt, get: Fetch = fetch, patience = PATIENCE): Promise<{ job: Job, shown: boolean }[]> {
  const tried = JSON.parse(hunt.setting(TRIED) ?? '{}') as Record<string, number>, tries = (j: Job): number => tried[j.id] ?? 0, turn = (j: Job): number => (j.stage === 'applied' ? 1 : j.stage === 'saved' ? 2 : 0)
  const due = hunt.jobs({ open: true, limit: 10_000 }).rows.filter(j => j.url && !j.description && tries(j) < TRIES).sort((a, b) => tries(a) - tries(b) || turn(a) - turn(b) || b.id - a.id).slice(0, TEXTS_AT_ONCE)
  if (due.length === 0) return []
  const boards = new Map<string, Promise<Listing[] | null>>(), kept: { job: Job, shown: boolean }[] = []
  const on = (ats: Parameters<typeof readBoard>[1], board: string) => { const k = `${ats}/${board}`; if (!boards.has(k)) boards.set(k, readBoard(get, ats, board).catch(() => null)); return boards.get(k)! }
  await Promise.all(due.map(async (j) => {
    const p = postingOf(j.url!), board = p ? await inTime(on(p.ats, p.board), patience) : null, l = p ? board?.find(x => x.key === `${p.ats}:${p.id}`) : await inTime(readPosting(get, j.url!, hunt.now(), j.role).catch(() => null), patience)
    const whole = l?.text && (!l.shown || l.text.split(/\s+/).length >= A_WHOLE_POSTING) ? l.text : null
    if (!whole) { tried[j.id] = board ? TRIES : tries(j) + 1; return }
    delete tried[j.id]
    if (hunt.job(j.id).description) return
    if (l!.shown) markOffPage(hunt, j.id, true)
    kept.push({ job: hunt.changeJob(j.id, { description: whole }), shown: l!.shown === true })
  }))
  hunt.set(TRIED, JSON.stringify(tried))
  return kept.sort((a, b) => b.job.id - a.job.id)
}
export function changed(hunt: Hunt): Changed[] {
  const all = looks(hunt)
  return waiting(hunt).flatMap((job) => {
    const k = all[job.id]
    if (!k || (!k.seen && !k.gone)) return []
    const lines = k.gone ? [] : news(k.lines, k.knew ?? []), place = !k.gone && fold(k.place) !== fold(k.was) ? k.place : null
    return k.gone || lines.length || place ? [{ job, gone: k.gone, lines, place, was: k.was, first: k.knew === null }] : []
  })
}
export async function stillFits(hunt: Hunt, id: number, words: string, get: Fetch): Promise<void> {
  const c = changed(hunt).find(x => x.job.id === id)
  if (!c) return
  if (c.gone) throw new Refusal(`#${id} isn't on ${c.job.company}'s job list any more, so it can't still fit.`, 'log_event closed, and tell the person.')
  const l = await readPosting(get, c.job.url!).catch(() => null), said = fold(words)
  if (!l?.text) throw new Refusal('Their posting couldn\'t be read just now, so nothing was cleared.', 'Try again in a few minutes.')
  if (said.split(' ').length < 5 || !fold(l.text).includes(said)) throw new Refusal('Those words aren\'t in the posting as it stands now, so nothing was cleared.', 'Read it whole, then give still_fits one whole line from it, word for word.')
  if (c.lines.some(x => fold(x).includes(said))) throw new Refusal('That is the line that could rule them out.', 'Give the words in the posting that show it still fits them. If there are none, it may not: ask_person, or log_event skipped.')
  const all = looks(hunt), k = all[id]!
  hunt.set(KEY, JSON.stringify({ ...all, [id]: { ...k, was: k.place, knew: k.lines } }))
}
export const sayChanged = (c: Changed): string => (c.gone ? 'It isn\'t on their job list any more.' : [c.place ? `It gives the place as ${c.place}. It was ${c.was} before.` : '', c.lines.length ? `It ${c.first ? 'says' : 'now says'}: "${c.lines.join('" "')}"` : ''].filter(Boolean).join(' '))

export const isWaiting = (hunt: Hunt, id: number): boolean => waiting(hunt).some(j => j.id === id)
export function takenOff(hunt: Hunt): TakenOff[] {
  const since = new Date(hunt.now().getTime() - KEPT * 86_400_000).toISOString()
  return (JSON.parse(hunt.setting(OFF) ?? '[]') as TakenOff[]).filter(t => t.at > since)
}
export function tookOff(hunt: Hunt, id: number, why: string): void {
  const j = hunt.job(id)
  hunt.set(OFF, JSON.stringify([...takenOff(hunt).filter(t => t.job_id !== id), { job_id: id, company: j.company, role: j.role, why, at: hunt.now().toISOString() }]))
}
export const sawTakenOff = (hunt: Hunt): void => hunt.set(OFF, '[]')
