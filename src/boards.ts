import ready from '../data/starter-boards.json' with { type: 'json' }
import { agrees, basicAnswer, boxFor, mayTell, mayTick, notSaying } from './basics.ts'
import { type Everyone, type Ask, asks, searchWorkable } from './workable.ts'
import { closeness, sampled, type Text } from './closest.ts'
import { notOnResume, rarestOnResume } from './named.ts'
import { sponsors } from './sponsor.ts'
import { landOf, US } from './land.ts'
import { inCodes, shutsOut, stateNamed, stateOf, statesIn } from './states.ts'
import { type Hunt, Refusal } from './hunt.ts'
import { floorFor } from './rules.ts'
import { asksZone, localDate, zoneBox, zoneSaid } from './time.ts'
import { boardsNamedOn, frontDoor, movedTo, pageAt, readSite, siteByName, siteHost, trySite } from './site.ts'
import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { firstTouch } from './contacts.ts'
import { aboutThem, ageOf, beenHere, OLD_AFTER, SEARCHED, type AiRule, aiRules, type Ats, type Limit, limitsIn, mailInstead, boardOf, companyKey, fold, likeness, named, plain, broader, type Pay, type Posting, postingOf, readPay, nearTitles, otherQuestion, plainTitle, postingKey, titleAt, viewedAt, words } from './text.ts'

export type Listing = { key: string, company: string, role: string, url: string, place: string, remote: boolean | null, posted: string | null, pay: Pay | null, text: string | null, lacks?: string[], near?: boolean, aged?: boolean, form?: FormNeeds, says?: string[], also?: { place: string, url: string }[], unnamed?: boolean, shown?: true }
export type FormQuestion = { question: string, required: boolean, kind: string, choices: string[], note?: string | null }
const under = (html: unknown): string | null => plain(String(html ?? '')).trim() || null
export type Form = { title: string, questions: FormQuestion[], ai: AiRule[], limits: Limit[], mail: string[], open: true } | { open: false }
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>

const ATS: Ats[] = ['ashby', 'greenhouse', 'workable', 'lever']
const tidy = (slug: string) => slug.replace(/[-_.]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

async function json(get: Fetch, url: string, init: RequestInit = {}): Promise<any | null> {
  const res = await get(url, { ...init, signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'job-hunter-mcp (+https://github.com/felt-network/job-hunter-mcp)', ...init.headers } })
  if (res.status === 404 || res.status === 410) return null
  if (!res.ok) throw new Error(`answered ${res.status}`)
  return res.body ? JSON.parse(await textBreathing(res.body)) : res.json()
}

const BREATH_MS = 15, SLICE = 1 << 20
const breathe = (): Promise<void> => new Promise<void>(r => setTimeout(r, 0))
async function textBreathing(body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader(), dec = new TextDecoder(), parts: string[] = []
  let since = performance.now()
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    for (let at = 0; at < chunk.value.length; at += SLICE) {
      parts.push(dec.decode(chunk.value.subarray(at, at + SLICE), { stream: true }))
      if (performance.now() - since > BREATH_MS) { await breathe(); since = performance.now() }
    }
  }
  parts.push(dec.decode())
  return parts.join('')
}

const enc = encodeURIComponent
const LEVER_GAP = 1100
let leverFree = 0
async function leverTurn(): Promise<void> {
  const wait = leverFree - Date.now()
  leverFree = Math.max(Date.now(), leverFree) + LEVER_GAP
  if (wait > 0) await new Promise(r => setTimeout(r, wait))
}

const ashbyPlace = (j: any): string => [j.location, ...(j.secondaryLocations ?? []).map((x: any) => x.location)].filter(Boolean).join(' / ')
const reallyRemote = (place: string, role: string): boolean => saysRemote({ place, role, remote: null }) || place.split(' / ').some(p => fold(p) in WIDER)

async function mapBreathing<T, U>(items: T[], each: (item: T) => U): Promise<U[]> {
  const out: U[] = []
  let since = performance.now()
  for (const item of items) {
    out.push(each(item))
    if (performance.now() - since > BREATH_MS) { await breathe(); since = performance.now() }
  }
  return out
}
export async function readBoard(get: Fetch, ats: Ats, board: string): Promise<Listing[] | null> {
  if (ats === 'ashby') {
    const d = await json(get, `https://api.ashbyhq.com/posting-api/job-board/${enc(board)}?includeCompensation=true`)
    if (d === null) return null
    return await mapBreathing(d.jobs.filter((j: any) => j.isListed !== false), (j: any): Listing => ({
      key: `ashby:${j.id}`, company: tidy(board), role: j.title.trim(), url: j.jobUrl, place: ashbyPlace(j),
      remote: j.workplaceType === 'Hybrid' ? reallyRemote(ashbyPlace(j), j.title.trim()) : j.workplaceType === 'Remote' || (j.isRemote ?? null), posted: j.publishedAt ?? null, pay: readPay(j.compensation?.compensationTierSummary ?? ''), text: j.descriptionPlain ?? null,
    }))
  }
  if (ats === 'greenhouse') {
    const d = await json(get, `https://boards-api.greenhouse.io/v1/boards/${enc(board)}/jobs?content=true`)
    if (d === null) return null
    return await mapBreathing(d.jobs, (j: any): Listing => {
      const text = plain(j.content ?? ''), place = (j.location?.name ?? '').replace(/\s*\|\s*-?\d+\.\d+/g, '')
      return { key: `greenhouse:${j.id}`, company: j.company_name ?? tidy(board), role: j.title.trim(), url: postingOf(j.absolute_url) ? j.absolute_url : `https://job-boards.greenhouse.io/${enc(board)}/jobs/${j.id}`, place, remote: /remote|anywhere/i.test(place) ? true : null, posted: j.first_published ?? null, pay: readPay(text), text }
    })
  }
  if (ats === 'lever') {
    await leverTurn()
    const d = await json(get, `https://api.lever.co/v0/postings/${enc(board)}?mode=json`)
    if (d === null) return null
    return await mapBreathing(d, (j: any): Listing => ({
      key: `lever:${j.id}`, company: tidy(board), role: j.text.trim(), url: j.hostedUrl, place: (j.categories?.allLocations ?? [j.categories?.location]).filter(Boolean).join(' / '), remote: j.workplaceType === 'remote' ? true : j.workplaceType === 'unspecified' ? null : false,
      posted: j.createdAt ? new Date(j.createdAt).toISOString() : null, pay: j.salaryRange ? { min: j.salaryRange.min, max: j.salaryRange.max, currency: j.salaryRange.currency, per: /hour/i.test(j.salaryRange.interval ?? '') ? 'hour' : 'year' } : readPay(j.additionalPlain ?? ''),
      text: [j.descriptionPlain, ...(j.lists ?? []).map((l: any) => `${l.text}\n${plain(l.content)}`), j.additionalPlain].filter(Boolean).join('\n\n'),
    }))
  }
  const d = await json(get, `https://apply.workable.com/api/v1/widget/accounts/${enc(board)}?details=true`)
  if (d === null) return null
  return await mapBreathing(d.jobs, (j: any): Listing => { const text = j.description ? plain(j.description) : null, at = (j.locations ?? []).filter((l: any) => !l.hidden).map((l: any) => [l.city, l.region, l.country].filter(Boolean).join(', ')); return {
    key: `workable:${j.shortcode}`, company: d.name ?? tidy(board), role: j.title.trim(), url: `https://apply.workable.com/${board}/j/${j.shortcode}/`, place: (at.length ? [...new Set(at)] : [[j.city, j.state, j.country].filter(Boolean).join(', ')]).join(' / '), remote: j.telecommuting ?? null, posted: j.published_on ? `${j.published_on}T00:00:00.000Z` : null, pay: text ? readPay(text) : null, text,
  } })
}

export type Search = { title: string, place: string | null, links: { site: string, url: string }[] }
const PLENTY = 20, FINDING = 5, LATELY = 14
const foundLately = (hunt: Hunt): number => (hunt.db.prepare('select count(*) n from jobs where added_at > ?').get(new Date(hunt.now().getTime() - LATELY * 86_400_000).toISOString()) as { n: number }).n
export function searches(hunt: Hunt): Search[] {
  const land = landOf(hunt.rules()), there = land === US ? '' : `, ${land.name}`, { titles, places, remote } = hunt.rules(), far = remote === 'only', near = (p => (p && !land.home.test(fold(p)) && !p.includes(land.name) ? `${p}${there}` : p))(places.find(p => !NOT_ENGLISH_REMOTE.test(p)) ?? null), place = far ? 'remote' : near
  if (boards(hunt).length >= PLENTY && pages(hunt).length === 0 && foundLately(hunt) >= FINDING) return []
  return titles.slice(0, 3).map(title => ({ title, place, links: [
    { site: 'Companies', url: `https://duckduckgo.com/?${new URLSearchParams({ q: `${title}${place ? ` ${place}` : ''} site:job-boards.greenhouse.io` })}` },
    { site: 'LinkedIn', url: `https://www.linkedin.com/jobs/search/?${new URLSearchParams({ keywords: title, ...(near ? { location: near } : {}), ...(far ? { f_WT: '2' } : {}), f_TPR: 'r604800' })}` },
    { site: 'Indeed', url: `${land.indeed}?${new URLSearchParams({ q: title, ...(place ? { l: place } : {}), fromage: '7' })}` },
  ] }))
}

export type Page = { id: number, company: string, url: string, added_at: string, looked_at: string | null }
const LOOK_EVERY = 3
export const pages = (hunt: Hunt): Page[] => hunt.db.prepare('select * from pages order by company collate nocase').all() as Page[]
export const pagesDue = (hunt: Hunt): Page[] => { const before = new Date(hunt.now().getTime() - LOOK_EVERY * 86_400_000).toISOString(); return pages(hunt).filter(p => p.looked_at === null || p.looked_at < before).sort((a, b) => (a.looked_at ?? '').localeCompare(b.looked_at ?? '')) }
export const lookedAt = (hunt: Hunt, id: number): boolean => hunt.db.prepare('update pages set looked_at = ? where id = ?').run(hunt.now().toISOString(), id).changes > 0
export const dropPage = (hunt: Hunt, id: number): boolean => hunt.db.prepare('delete from pages where id = ?').run(id).changes > 0
const handedOn = (company: string, link: string, now: string): string => `${company}: ${link} now goes to ${now}, a different site that never mentions them, so it was left out. Don't send anyone there. Find the address they use now`
const AT_ONCE = 30
export async function dropMoved(hunt: Hunt, get: Fetch): Promise<string[]> {
  const out: string[] = []
  await each(pagesDue(hunt).slice(0, AT_ONCE), 6, async (p) => { const now = await movedTo(get, p.url, p.company); if (now && dropPage(hunt, p.id)) out.push(handedOn(p.company, p.url, now)) })
  return out
}
const hostName = (url: string): string => tidy(new URL(url).hostname.split('.').find(x => !/^(www|careers?|jobs?|apply|work)$/i.test(x))!)
const ABOUT_ONE = /^(?:www\.)?(?:ycombinator\.com\/companies|wellfound\.com\/company|linkedin\.com\/company|builtin\w*\.(?:com|org)\/company)\/([^/?#]+)/i
const employerIn = (url: string): string | null => { const u = new URL(url), m = ABOUT_ONE.exec(`${u.hostname}${u.pathname}`); return m ? tidy(decodeURIComponent(m[1]!)) : null }

const read = new Map<string, string>()
export const textRead = (key: string): string | undefined => read.get(key)

const LEADS = /^(www\d?|careers?|jobs?|apply|work|join|about|company|boards?)$/i
export const ownPage = (url: string | null): string | null => (url === null || postingOf(url) || !URL.canParse(url) ? null : /^\d{5,}$/.exec(new URL(url).searchParams.get('gh_jid') ?? '')?.[0] ?? null)
export async function onBoard(get: Fetch, url: string, company = ''): Promise<string> {
  const job = ownPage(url)
  if (job === null) return url
  const host = new URL(url).hostname.split('.').slice(0, -1).filter(x => !LEADS.test(x)), name = fold(company), tried = new Set<string>()
  const first = async (names: string[]): Promise<string | null> => {
    for (const b of names) {
      if (b === '' || tried.has(b)) continue
      tried.add(b)
      if (await json(get, `https://boards-api.greenhouse.io/v1/boards/${enc(b)}/jobs/${job}`).catch(() => null)) return b
    }
    return null
  }
  const board = await first([...host.slice(-1), name.replace(/ /g, ''), name.split(' ')[0]!]) ?? await first(await boardsNamedOn(get, url).catch(() => []))
  return board === null ? url : `https://job-boards.greenhouse.io/${board}/jobs/${job}`
}
const BOARD_AT: Record<'ashby' | 'greenhouse' | 'lever', (s: string) => string> = { ashby: s => `https://jobs.ashbyhq.com/${s}`, greenhouse: s => `https://job-boards.greenhouse.io/${s}`, lever: s => `https://jobs.lever.co/${s}` }
export async function theirOwn(get: Fetch, company: string, role: string): Promise<{ board: string, match: Listing } | null> {
  const slug = fold(company).replace(/ /g, '')
  if (slug.length < 3) return null
  for (const ats of ['ashby', 'greenhouse', 'lever'] as const) {
    const ls = await readBoard(get, ats, slug).catch(() => null)
    if (!ls?.length) continue
    const best = ls.map(l => ({ l, s: likeness(l.role, role) })).filter(x => x.s >= 0.6).sort((x, y) => y.s - x.s)[0]
    if (best) return { board: BOARD_AT[ats](slug), match: best.l }
  }
  return null
}
export async function readPosting(get: Fetch, asked: string, now: Date = new Date(), role?: string): Promise<Listing | null> {
  const url = await onBoard(get, asked)
  const p = postingOf(url), l = p ? (await readBoard(get, p.ats, p.board))?.find(x => x.key === `${p.ats}:${p.id}`) : await pageAt(get, url, now, role).catch(() => null)
  if (l?.text) read.set(l.key, l.text)
  return l ?? null
}

export async function addBoards(hunt: Hunt, names: string[], get: Fetch = fetch, within = SCAN_FOR): Promise<{ added: string[], by_hand: string[], missing: string[], left: string[] }> {
  const added: string[] = [], by_hand: string[] = [], missing: string[] = [], left = new Set(names), stop = Date.now() + within, began = new Map<string, number>()
  const put = (ats: Ats | 'site', board: string, company: string, n: number | null) => {
    hunt.db.prepare('insert into boards (ats, board, company, added_at, jobs_seen) values (?,?,?,?,?) on conflict (ats, board) do update set company = excluded.company, jobs_seen = excluded.jobs_seen, error = null').run(ats, board, company, hunt.now().toISOString(), n)
    added.push(`${company} (${ats}/${board}, ${n === null ? 'busy just now, so it is read next time' : `${n.toLocaleString('en-US')} open ${n === 1 ? 'job' : 'jobs'}`})`)
  }
  const one = async (name: string): Promise<void> => {
    const link = /https?:\/\/\S+/i.exec(name)?.[0], exact = boardOf(link ?? name)
    if (link && !exact) {
      if (!URL.canParse(link)) { missing.push(`${name}: that link isn't a web address`); return }
      const company = name.replace(link, '').replace(/[\s,:|-]+$/, '').trim() || employerIn(link) || hostName(link)
      const host = siteHost(link), jobs = host && await trySite(hunt, get, host)
      const readable = (ats: Ats | 'site', board: string, n: number | null) => { hunt.db.prepare('delete from pages where company = ? collate nocase or url = ?').run(company, link); put(ats, board, company, n) }
      if (host && jobs) { readable('site', host, jobs); return }
      const door = await frontDoor(get, link.replace(/^http:/i, 'https:'), company), theirs = door.board && await readBoard(get, door.board.ats, door.board.board).catch(() => 'busy' as const)
      if (theirs) { readable(door.board!.ats, door.board!.board, theirs === 'busy' ? null : theirs.length); return }
      if (door.stranger) { hunt.db.prepare('delete from pages where url = ?').run(link); missing.push(handedOn(company, link, door.stranger)); return }
      for (const h of door.hosts) { const n = h !== host && siteHost(`https://${h}/`) ? await trySite(hunt, get, h) : null; if (n) { readable('site', h, n); return } }
      const page = door.page ?? link
      hunt.db.prepare('delete from pages where company = ? collate nocase and url <> ?').run(company, page)
      hunt.db.prepare('insert into pages (company, url, added_at) values (?,?,?) on conflict (url) do update set company = excluded.company').run(company, page, hunt.now().toISOString())
      by_hand.push(`${company}, ${page}`)
      return
    }
    const slug = fold(name).replace(/ /g, ''), dashed = fold(name).replace(/ /g, '-')
    const found = async (list: Ats[]): Promise<boolean> => {
      for (const ats of list) for (const board of new Set([slug, dashed])) {
        const jobs = await readBoard(get, ats, board).catch(() => null)
        if (jobs?.length) { put(ats, board, name.trim(), jobs.length); return true }
      }
      return false
    }
    if (exact) {
      try {
        const list = await readBoard(get, exact.ats, exact.board)
        if (list !== null) { put(exact.ats, exact.board, list[0]?.company ?? tidy(exact.board), list.length); return }
      }
      catch (e) { missing.push(`${name}: ${(e as Error).message}`); return }
    }
    else {
      if (await found(ATS.filter(a => a !== 'lever'))) return
      const site = await siteByName(hunt, get, slug, dashed)
      if (site) { put('site', site.host, name.trim(), site.jobs); return }
      if (await found(['lever'])) return
    }
    missing.push(`${name}: no job board a program can read. Add its website with the name, like "${name} https://...". Its home page will do: the way to its jobs is found from there, or it goes on the list to look at by hand.`)
  }
  let late: NodeJS.Timeout | undefined
  const enough = new Promise<void>((done) => { late = setTimeout(done, within) })
  await Promise.race([enough, each(names, 6, async (name) => { if (Date.now() >= stop) return; began.set(name, Date.now()); await one(name); if (Date.now() < stop) left.delete(name) })])
  clearTimeout(late)
  for (const name of left) if ((began.get(name) ?? Infinity) <= stop - within / 2) { left.delete(name); missing.push(`${name}: its website took too long. Don't add it again as it is. Find the page on its own site that lists its jobs, open it, and make sure it shows openings. Then add that link with the name. Not a job site like Indeed or LinkedIn, and never an address you guessed. If you can't find one, leave it out`) }
  return { added: [...added], by_hand: [...by_hand], missing: [...missing], left: [...left] }
}

async function each<T>(list: T[], at: number, run: (x: T) => Promise<void>): Promise<void> {
  const left = [...list]
  await Promise.all(Array.from({ length: Math.min(at, left.length) }, async () => { for (let x = left.shift(); x !== undefined; x = left.shift()) await run(x) }))
}

export type Board = { ats: Ats | 'site', board: string, company: string | null, read_at: string | null, jobs_seen: number | null, error: string | null }
export type Ready = 'tech' | 'everyday'
export const READY: Record<Ready, number> = { tech: ready.tech.length, everyday: ready.everyday.length }
const gone = (hunt: Hunt): string[] => JSON.parse(hunt.setting('boards_gone') ?? '[]') as string[]
export function appliedAt(hunt: Hunt): [Ats, string, string][] {
  const have = new Set([...gone(hunt), ...boards(hunt).map(b => `${b.ats}/${b.board}`.toLowerCase())]), never = new Set(hunt.rules().never.map(companyKey)), out: [Ats, string, string][] = []
  for (const j of hunt.db.prepare("select company, url from jobs where url is not null and stage not in ('saved', 'skipped') order by id desc").all() as { company: string, url: string }[]) {
    const b = boardOf(j.url), key = b && `${b.ats}/${b.board}`.toLowerCase()
    if (!b || !key || have.has(key) || b.board === 'embed' || never.has(companyKey(j.company))) continue
    have.add(key); out.push([b.ats, b.board, j.company])
  }
  return out
}
const keyOf = (ats: string, board: string): string => `${ats}/${board}`.toLowerCase(), off = (hunt: Hunt): string[] => JSON.parse(hunt.setting('boards_off') ?? '[]') as string[]
const unfollowed = (hunt: Hunt, which: Ready): string[][] => { const not = new Set([...gone(hunt), ...off(hunt), ...boards(hunt).map(b => keyOf(b.ats, b.board))]); return ready[which].filter(([ats, board]) => !not.has(keyOf(ats!, board!))) }
const ON_IT = 40
export function grown(hunt: Hunt): { which: Ready, more: number }[] {
  return (['tech', 'everyday'] as const).flatMap((which) => { const list = new Set(ready[which].map(([ats, board]) => keyOf(ats!, board!))), on = boards(hunt).filter(b => list.has(keyOf(b.ats, b.board))).length, more = unfollowed(hunt, which).length; return on >= ON_IT && more > 20 ? [{ which, more }] : [] })
}
export function unfollow(hunt: Hunt, ats: string, board: string): boolean {
  const was = dropBoard(hunt, ats, board)
  if (was) hunt.set('boards_off', JSON.stringify([...new Set([...off(hunt), keyOf(ats, board)])]))
  return was
}
export function follow(hunt: Hunt, which: Ready | 'applied'): number {
  const put = hunt.db.prepare('insert or ignore into boards (ats, board, company, added_at) values (?,?,?,?)'), all: string[][] = which === 'applied' ? appliedAt(hunt) : unfollowed(hunt, which)
  return all.reduce((n, [ats, board, company]) => n + Number(put.run(ats!, board!, company!, hunt.now().toISOString()).changes), 0)
}
export const boards = (hunt: Hunt): Board[] => hunt.db.prepare('select ats, board, company, read_at, jobs_seen, error from boards order by company collate nocase').all() as Board[]
export const dropBoard = (hunt: Hunt, ats: string, board: string): boolean => hunt.db.prepare('delete from boards where ats = ? and board = ?').run(ats, board).changes > 0

const AMERICAS = ['north america', 'americas', 'amer'], EUROPE = ['europe', 'emea']
const WIDER: Record<string, string[]> = {
  'united states': ['usa', 'us', 'u s', ...AMERICAS], usa: ['united states', 'us', 'u s', ...AMERICAS], us: ['united states', 'usa', 'u s', ...AMERICAS], canada: AMERICAS,
  'united kingdom': ['uk', ...EUROPE], uk: ['united kingdom', ...EUROPE], germany: EUROPE, france: EUROPE, spain: EUROPE, netherlands: EUROPE, ireland: EUROPE, poland: EUROPE, portugal: EUROPE, italy: EUROPE, sweden: EUROPE,
}
const NOT_ENGLISH_REMOTE = /\bremote\b|anywhere|worldwide|distributed|\bwork (at|from) home\b|\btelecommut/i
const TITLED_REMOTE = /[-–—(,|/:]\s*(100% |fully |us |usa )?(remote|work (at|from) home|telecommute)\b(?! (sens|support|monitor|patient|access|desk|control|work))|\bremote\s*[)\]]?\s*$/i
export const saysRemote = (l: Pick<Listing, 'place' | 'role' | 'remote'>): boolean => l.remote === true || NOT_ENGLISH_REMOTE.test(l.place) || (l.remote === null && TITLED_REMOTE.test(l.role))
const COUNTRIES = new Set([...Object.keys(WIDER), ...Object.values(WIDER).flat(), 'australia', 'new zealand', 'india', 'japan', 'singapore', 'brazil', 'mexico', 'austria', 'belgium', 'denmark', 'finland', 'norway', 'switzerland'])
const broadPlace = (p: string): boolean => COUNTRIES.has(fold(p)) || NOT_ENGLISH_REMOTE.test(p)
function theirPlace(places: string[], at: string, remote: boolean): boolean {
  if (places.length === 0) return true
  const here = !remote && places.some(p => !broadPlace(p)) && !eachPlace(at).some(part => COUNTRIES.has(fold(part))) ? places.filter(p => !broadPlace(p)) : places, spot = ` ${fold(at)} `, coded = ` ${fold(inCodes(at))} `, states = statesIn(at)
  return here.some((p) => { const state = stateNamed(p); return [fold(p), ...(WIDER[fold(p)] ?? [])].some(w => spot.includes(` ${w} `)) || (p.includes(',') && coded.includes(` ${fold(inCodes(p))} `)) || (state !== null && states.has(state)) })
}

const eachPlace = (at: string): string[] => at.split(/[;/•|]|\b(?:or|and)\b/i).map(p => p.trim()).filter(Boolean)
const PLAINLY_REMOTE = /^(fully |100% )?(remote|work (at|from) home)$/i, THE_WORLD = /^(remote )?(anywhere|worldwide|global|globally)$/i
/** "San Francisco / Remote" takes someone who lives elsewhere. "Remote / Germany / France" doesn't. */
function openTo(at: string): boolean {
  const all = eachPlace(at)
  return all.some(p => THE_WORLD.test(p)) || (all.some(p => PLAINLY_REMOTE.test(p)) && !all.some(p => COUNTRIES.has(fold(p))))
}

export function fits(hunt: Hunt, l: Listing, ask: { titles?: string[] } = {}): { ok: true, rank: number } | { ok: false, why: 'title' | 'skip word' | 'place' | 'pay' } {
  const rules = hunt.rules(), titles = ask.titles ?? rules.titles, folded = ` ${fold(l.role)} `
  const rank = titleAt(l.role, titles, false)
  if (titles.length > 0 && rank < 0) return { ok: false, why: 'title' }
  if (rules.skip_words.some(w => folded.includes(` ${fold(w)} `))) return { ok: false, why: 'skip word' }
  const remote = saysRemote(l)
  const near = l.near === true || theirPlace(rules.places, l.place, remote)
  const nowhere = l.place.trim() === '' || openTo(l.place)
  if (rules.remote === 'only' ? !(remote && (near || nowhere)) : !(near || (remote && nowhere))) return { ok: false, why: 'place' }
  if (l.pay && l.pay.currency === landOf(rules).currency && l.pay.max < (floorFor(rules, l.pay.per) ?? 0)) return { ok: false, why: 'pay' }
  return { ok: true, rank: Math.max(rank, 0) + (rules.remote === 'prefer' && !remote ? 100 : 0) }
}

export type Near = { title: string, jobs: number, at: string[] }
export const SCAN_FOR = 40_000
const FRESH = 20 * 60_000
const lately = new WeakMap<Fetch, Map<string, { at: number, zip: Buffer }>>()
async function readLately(get: Fetch, ats: Ats, board: string): Promise<{ list: Listing[] | null, kept: boolean }> {
  const kept = lately.get(get) ?? new Map<string, { at: number, zip: Buffer }>(), key = `${ats}/${board}`, was = kept.get(key)
  lately.set(get, kept)
  if (was && Date.now() - was.at < FRESH) return { list: JSON.parse(gunzipSync(was.zip).toString()) as Listing[], kept: true }
  const list = await readBoard(get, ats, board)
  if (list) { kept.set(key, { at: Date.now(), zip: gzipSync(JSON.stringify(list), { level: 1 }) }); setTimeout(() => { const now = kept.get(key); if (now && Date.now() - now.at >= FRESH) kept.delete(key) }, FRESH + 1000).unref() }
  return { list, kept: false }
}
export type Other = Listing & { job: number | null }
export async function othersAt(hunt: Hunt, get: Fetch, p: Posting, company: string): Promise<Other[] | null> {
  const { list } = await readLately(get, p.ats, p.board)
  if (!list) return null
  const here = `${p.ats}:${p.id}`, names = new Set([fold(list.find(l => l.key === here)?.role ?? '')]), out: (Other & { rank: number })[] = [], resume = hunt.resume()?.text
  const noLink = (hunt.db.prepare('select role from jobs where company_key = ? and applied_at is not null and posting_key is null').all(companyKey(company)) as { role: string }[]).map(j => j.role)
  for (const l of list) {
    const f = l.key === here ? null : fits(hunt, l), job = hunt.db.prepare('select id, stage from jobs where posting_key = ?').get(l.key) as { id: number, stage: string } | undefined
    if (!f?.ok || (job && job.stage !== 'saved') || hunt.passedOn(l.key) || names.has(fold(l.role)) || noLink.some(r => likeness(r, l.role) >= 0.85)) continue
    names.add(fold(l.role)); out.push({ ...l, job: job?.id ?? null, rank: f.rank })
  }
  const close = resume ? closeness(resume, out, list) : new Map<string, number>()
  return out.sort((a, b) => (close.get(b.key) ?? 0) - (close.get(a.key) ?? 0) || a.rank - b.rank)
}
const searchedLately = new WeakMap<Fetch, Map<string, { at: number, got: Promise<Everyone> }>>()
function lookedFor(get: Fetch, list: Ask[], days: number, further: boolean, stop: number, reuse: boolean): Promise<Everyone> {
  const kept = searchedLately.get(get) ?? new Map<string, { at: number, got: Promise<Everyone> }>(), key = JSON.stringify([list, days]), was = kept.get(key)
  searchedLately.set(get, kept)
  if (reuse && was && Date.now() - was.at < FRESH) return was.got
  const got = searchWorkable(get, list, days, further, stop).then((r) => { if (r.trouble) kept.delete(key); return r })
  kept.clear(); kept.set(key, { at: Date.now(), got })
  return got
}
/** What a form still needs from the person: required questions with nothing saved, and whether they have to send it themselves. */
export type FormNeeds = { need: string[], theirs: boolean }
type Asked = ReturnType<typeof matchForm>[number]
export const unanswered = (asked: Asked[]): Asked[] => asked.filter(q => q.required && q.answer === null && !q.file && (!q.hint || /^ASK/.test(q.hint.say)))
const FORMS = new WeakMap<Fetch, Map<string, { at: number, form: Form | null }>>(), FORM_KEEPS = 20 * 60_000, FORMS_AT_ONCE = 6
async function formsOf(hunt: Hunt, from: Listing[], get: Fetch): Promise<Map<string, FormNeeds | 'closed'>> {
  const out = new Map<string, FormNeeds | 'closed'>(), kept = FORMS.get(get) ?? new Map<string, { at: number, form: Form | null }>(), left = [...from]
  FORMS.set(get, kept)
  const one = async (): Promise<void> => {
    for (let l = left.shift(); l; l = left.shift()) {
      const door = postingOf(l.url) ?? viewedAt(l.url), had = kept.get(l.key), now = hunt.now().getTime()
      if (!door) continue
      const form = had && now - had.at < FORM_KEEPS ? had.form : await readForm(door, get).catch(() => null)
      if (!form) continue
      kept.set(l.key, { at: had?.form === form ? had.at : now, form })
      if (!form.open) { out.set(l.key, 'closed'); continue }
      const asked = matchForm(hunt, form.questions, null, l.company), held = asked.filter(q => q.required && q.hint?.waiting !== undefined)
      out.set(l.key, { need: [...new Set([...unanswered(asked), ...held])].map(q => q.question), theirs: form.ai.some(x => x.stops) || asked.some(q => q.hint?.theirs) })
    }
  }
  await Promise.all(Array.from({ length: FORMS_AT_ONCE }, one))
  return out
}

export type Scan = { words: string[], read: number, kept: number, unread: number, slow_down: boolean, failed: { board: string, error: string }[], open: number, left_out: Record<string, number>, near: Near[], exact: number, seen_before: number, untold: number, found: (Listing & { no: number, known: string | null, broader: boolean })[], still: (Listing & { no: number })[], waiting: number, ready: number[], later: { company: string, jobs: number }[], held: { company: string, jobs: number }[], by_resume: boolean, tried: number, searched: { asked: number, jobs: number, days: number, trouble: string | null } | null }
const FEW = 5
export const NO_VISA = 'won\'t sponsor a visa'

export function rememberPosted(hunt: Hunt, l: Listing): void {
  if (l.posted) hunt.db.prepare('update jobs set posted = ? where posting_key = ? and posted is not ?').run(l.posted, l.key, l.posted)
  hunt.db.prepare('insert into seen (posting_key, first_seen, posted, url) values (?, ?, ?, ?) on conflict (posting_key) do update set posted = excluded.posted, url = excluded.url').run(l.key, hunt.now().toISOString(), l.posted, l.url)
}

export function opened(hunt: Hunt, l: Listing): number | null {
  const saved = hunt.db.prepare('select 1 from jobs where posting_key = ?').get(l.key), known = hunt.db.prepare('select open from seen where posting_key = ?').get(l.key) as { open: number } | undefined
  rememberPosted(hunt, l)
  if (saved || known?.open === 0) return null
  return (hunt.db.prepare('update seen set open = 1 where posting_key = ? returning rowid as no').get(l.key) as { no: number }).no
}
export const openPostings = (hunt: Hunt): { no: number, posting_key: string }[] => hunt.db.prepare('select rowid as no, posting_key from seen where open = 1 and posting_key not in (select posting_key from jobs where posting_key is not null) order by rowid').all() as { no: number, posting_key: string }[]
export function linkOf(hunt: Hunt, no: number): string {
  const s = hunt.db.prepare('select url from seen where rowid = ?').get(no) as { url: string | null } | undefined
  if (!s) throw new Refusal(`Nothing here has been shown as ${no}.`)
  if (!s.url) throw new Refusal(`The link for ${no} wasn't kept.`, 'Give the link instead.')
  return s.url
}
export function passOn(hunt: Hunt, which: (number | string)[], why: string): number {
  const all = openPostings(hunt).map(o => o.no), at = hunt.now().toISOString(), put = hunt.db.prepare('update seen set open = 0, why = ?, passed_at = ? where rowid = ?')
  const byLink = hunt.db.prepare('insert into seen (posting_key, first_seen, open, why, passed_at, url) values (?, ?, 0, ?, ?, ?) on conflict (posting_key) do update set open = 0, why = excluded.why, passed_at = excluded.passed_at, url = coalesce(url, excluded.url)')
  if (why.trim() === '') throw new Refusal('Say why, in a few words. It is shown to whoever looks at that posting next, so nobody decides it twice.')
  const links = which.filter(w => typeof w === 'string'), go = all.filter(n => which.includes(n))
  for (const n of go) put.run(why.trim(), at, n)
  for (const l of links) byLink.run(postingKey(l), at, why.trim(), at, /^https?:\/\//i.test(l) ? l : null)
  return go.length + links.length
}

/** To show what is left to decide, only the boards those postings came from have to be read. Where a link was never kept, all of them. */
function holding(hunt: Hunt, undecided: boolean): (b: { ats: string, board: string }) => boolean {
  if (!undecided) return () => true
  const at = (hunt.db.prepare('select s.url, s.posting_key from seen s').all() as { url: string | null, posting_key: string }[]), left = new Set(openPostings(hunt).map(o => o.posting_key)), from = at.filter(x => left.has(x.posting_key) && !x.posting_key.startsWith(SEARCHED)).map(x => (x.url === null ? null : postingOf(x.url)))
  if (from.some(p => p === null)) return () => true
  const on = new Set(from.map(p => `${p!.ats}/${p!.board}`.toLowerCase()))
  return b => on.has(`${b.ats}/${b.board}`.toLowerCase())
}
export function saidOf(phrases: string[], l: Pick<Listing, 'role' | 'text'>): string[] {
  const all = ` ${fold(`${l.role} ${l.text ?? ''}`)} `
  return phrases.filter((p) => { const f = fold(p); return f !== '' && (all.includes(` ${f} `) || all.includes(` ${f}s `)) })
}

/** One job, posted again for another town: the same employer, title, words and pay, and remote or not alike. Anything less could be a second opening. */
export const sameJob = (l: Listing): string | null => (l.text?.trim() ? createHash('sha256').update([companyKey(l.company), fold(l.role), fold(l.text), l.remote === true, l.pay && [l.pay.min, l.pay.max, l.pay.per, l.pay.currency]].map(x => JSON.stringify(x)).join('|')).digest('hex').slice(0, 20) : null)
export const PLACES_NAMED = 10
const BEEN = 'at an employer they have been in touch with', COPIES = 'the same job posted for another place'
export async function scan(hunt: Hunt, q: { titles?: string[], words?: string[], since?: string, again?: boolean, undecided?: boolean, new_employers?: boolean, limit: number, within?: number, reuse?: boolean }, get: Fetch = fetch): Promise<Scan> {
  const names = hunt.boardNames(), stop = Date.now() + (q.within ?? SCAN_FOR), oldest = boards(hunt).filter(holding(hunt, q.undecided ?? false)).sort((a, b) => (a.read_at ?? '').localeCompare(b.read_at ?? ''))
  const told = new Set<string>(), out: Scan = { words: [], read: 0, kept: 0, unread: 0, slow_down: false, failed: [], open: 0, left_out: {}, near: [], exact: 0, seen_before: 0, untold: 0, found: [], still: [], waiting: 0, ready: [], later: [], held: [], by_resume: false, tried: 0, searched: null }, passed = new Map<string, Near>(), met = new Set<string>(), spot = (l: Listing) => `${companyKey(l.company)}|${fold(l.role)}|${fold(l.place.split(/[,/]/)[0]!)}`, listed = new Set<string>(), sample = new Map<string, Text[]>()
  const keep = (list: Listing[]) => { for (const l of list) listed.add(spot(l)); sampled(sample, list) }
  const ranked: { l: Listing, rank: number, broader: boolean }[] = [], wide: { l: Listing, rank: number }[] = [], phrases = q.words ?? [], enough = Math.min(2, phrases.length), titles = (q.undecided ? null : q.titles) ?? (phrases.length ? [] : hunt.rules().titles), only = q.undecided ? q.titles ?? null : null
  const name = (l: { role: string, company: string }) => { const title = plainTitle(l.role).replace(/( [mwfdx]){2,}$/, ''), key = [...new Set(words(title))].sort().join(' '); if (title) { const n = passed.get(key) ?? { title, jobs: 0, at: [] }; n.jobs++; if (!n.at.includes(l.company)) n.at.push(l.company); passed.set(key, n) } }
  const visa = hunt.rules().needs_sponsor, willing = (l: Listing): boolean => visa !== null && l.text !== null && sponsors(l.text, visa)?.says === 'yes'
  const home = hunt.homeState(), away = (l: Listing): boolean => { const no = home !== null && l.text !== null && shutsOut(l.text, home) !== null; if (no) out.left_out[`not hiring in ${home}`] = (out.left_out[`not hiring in ${home}`] ?? 0) + 1; const refused = !no && visa !== null && l.text !== null && sponsors(l.text, visa)?.says === 'no'; if (refused) out.left_out[NO_VISA] = (out.left_out[NO_VISA] ?? 0) + 1; return no || refused }
  const been = new Set(q.new_employers ? firstTouch(hunt).keys() : []), metBefore = (l: Listing): boolean => { const yes = been.has(companyKey(l.company)); if (yes) out.left_out[BEEN] = (out.left_out[BEEN] ?? 0) + 1; return yes }
  const take = (l: Listing, rank: number, wider: boolean) => {
    const shut = hunt.shut(l.company, l.role, l.text, l.url)
    if (q.since && l.posted && l.posted < q.since) out.left_out['older'] = (out.left_out['older'] ?? 0) + 1
    else if (!q.again && isSeen.get(l.key)) out.seen_before++
    else if (shut !== null) out.left_out[shut] = (out.left_out[shut] ?? 0) + 1
    else ranked.push({ l, rank: rank + (l.aged || (l.posted && ageOf(l.posted, hunt.now()).old) ? 500 : 0), broader: wider })
  }
  const forget = hunt.db.prepare('delete from seen where rowid = ?'), settle = hunt.db.prepare('update seen set open = 0 where rowid = ?')
  const undecided = new Map(openPostings(hunt).map(o => [o.posting_key, o.no])), isSeen = hunt.db.prepare('select 1 from seen where posting_key = ?'), jobAt = hunt.db.prepare('select id, stage from jobs where posting_key = ?'), kept = new Set((hunt.db.prepare('select posting_key from jobs where posting_key is not null').all() as { posting_key: string }[]).map(j => j.posting_key))
  const unmarked = new Set((hunt.db.prepare('select posting_key from seen where same is null').all() as { posting_key: string }[]).map(x => x.posting_key)), mark = hunt.db.prepare('update seen set same = ?, spots = ? where posting_key = ?')
  const done = new Map<string, Set<string>>(), settled = new Set<string>(), firsts = new Map<string, Listing>()
  const sift = (list: Listing[]) => {
    for (const l of list) {
      if (unmarked.has(l.key)) mark.run(sameJob(l), JSON.stringify([fold(l.place)]), l.key)
      if (kept.has(l.key)) {
        rememberPosted(hunt, l)
        const same = sameJob(l), skipped = (jobAt.get(l.key) as { stage: string }).stage === 'skipped'
        if (same && !skipped) settled.add(same)
        if (same && skipped) done.set(same, (done.get(same) ?? new Set()).add(fold(l.place)))
      }
      const no = q.again ? undefined : undecided.get(l.key)
      if (no !== undefined) { if (hunt.shut(l.company, l.role, l.text, l.url) || away(l)) settle.run(no); else if (!fits(hunt, l, { titles: [] }).ok) forget.run(no); else { rememberPosted(hunt, l); out.still.push({ ...l, no }) } continue }
      const fit = fits(hunt, l, { titles })
      if (!fit.ok) {
        const loose = fit.why === 'title' ? fits(hunt, l, { titles: [] }) : fit
        if (loose.ok && (titleAt(l.role, titles) >= 0 || broader(l.role, titles))) { wide.push({ l, rank: loose.rank }); continue }
        out.left_out[fit.why] = (out.left_out[fit.why] ?? 0) + 1
        if (loose.ok) name(l)
        continue
      }
      if (away(l) || metBefore(l)) continue
      if (phrases.length && l.text === null) { out.untold++; continue }
      if (phrases.length && (l.says = saidOf(phrases, l)).length < enough) { out.left_out['saying too few of the words'] = (out.left_out['saying too few of the words'] ?? 0) + 1; continue }
      out.exact++
      take(l, fit.rank - (l.says?.length ?? 0), false)
    }
  }
  const wanted = asks(hunt.rules(), titles.length ? titles : phrases, broadPlace), within = q.since ? Math.max(1, Math.round((hunt.now().getTime() - Date.parse(q.since)) / 86_400_000)) : OLD_AFTER
  const everyone = wanted.length && (!q.undecided || openPostings(hunt).some(o => o.posting_key.startsWith(SEARCHED))) ? lookedFor(get, wanted, within, !q.since, stop, q.reuse ?? false) : null
  await each(oldest, 8, async (b) => {
    if (Date.now() >= stop || told.has(b.ats)) { out.unread++; return }
    const stamp = hunt.now().toISOString()
    let list: Listing[], open = 0
    try {
      if (b.ats === 'site') {
        const near = hunt.rules().places.filter(p => !broadPlace(p)).map(p => p.split(',')[0]!.trim())
        const r = await readSite(hunt, get, b.board, { near, title: w => titles.length === 0 || titleAt(w, titles) >= 0, place: w => theirPlace([...hunt.rules().places, ...near], w, NOT_ENGLISH_REMOTE.test(w)) })
        list = r.list; open = r.open
        for (const k of r.keys) if (!list.some(l => l.key === k)) met.add(k)
        const missed = r.open - r.list.length - r.other_place - r.later, spots = [...near, ...near.map(p => stateNamed(hunt.rules().places.find(x => x.startsWith(p)) ?? '') ?? '')].filter(Boolean)
        if (missed > 0) out.left_out['title'] = (out.left_out['title'] ?? 0) + missed
        for (const w of r.other_title) { const role = spots.reduce((t, p) => t.replace(new RegExp(`\\b${fold(p)}( [a-z]{2})?\\b`, 'g'), ' '), fold(w)).trim(); if (role) name({ role, company: `${b.company ?? b.board}${r.placed ? '' : ', town not given'}` }) }
        if (r.other_place) out.left_out['place'] = (out.left_out['place'] ?? 0) + r.other_place
        if (r.later) out.later.push({ company: b.company ?? b.board, jobs: r.later })
      }
      else {
        const { list: got, kept } = q.reuse ? await readLately(get, b.ats, b.board) : { list: await readBoard(get, b.ats, b.board), kept: false }
        if (kept) out.kept++
        if (got === null && b.read_at === null) { dropBoard(hunt, b.ats, b.board); hunt.set('boards_gone', JSON.stringify([...gone(hunt), `${b.ats}/${b.board}`.toLowerCase()])); return }
        if (got === null) throw new Error('the board is gone')
        list = got; open = got.length
      }
    }
    catch (e) {
      if ((e as Error).message === 'answered 429') { if (b.ats !== 'site') told.add(b.ats); out.unread++; out.slow_down = true; return }
      const error = (e as Error).name === 'TimeoutError' ? 'no answer in 20 seconds' : (e as Error).message
      hunt.db.prepare('update boards set error = ? where ats = ? and board = ?').run(error, b.ats, b.board)
      out.failed.push({ board: b.company ?? b.board, error })
      return
    }
    hunt.db.prepare('update boards set read_at = ?, jobs_seen = ?, error = null where ats = ? and board = ?').run(stamp, open, b.ats, b.board)
    list = list.filter(l => !met.has(l.key) && met.add(l.key))
    for (const l of list) { if (b.company) l.company = b.company; l.company = hunt.knownAs(l.company, l.url, names); if (l.remote === null && saysRemote(l)) l.remote = true }
    keep(list)
    out.read++; out.open += open
    sift(list)
  })
  if (everyone) {
    const { list, asked, trouble } = await everyone, there = listed, mine = new Set((hunt.db.prepare('select company_key, role from jobs').all() as { company_key: string, role: string }[]).map(j => `${j.company_key}|${fold(j.role)}`))
    const fresh = list.filter(l => !there.has(spot(l)) && (kept.has(l.key) || !mine.has(`${companyKey(l.company)}|${fold(l.role)}`)) && !met.has(l.key) && met.add(l.key))
    keep(fresh); out.searched = { asked, jobs: list.length, days: within, trouble }
    sift(fresh)
  }
  for (const { l, rank } of wide) {
    if (away(l) || metBefore(l)) continue
    if (out.exact < FEW) take(l, rank + 1000, true)
    else { out.left_out['title'] = (out.left_out['title'] ?? 0) + 1; name(l) }
  }
  if (out.failed.length === 0 && out.unread === 0) for (const [key, no] of undecided) if (!met.has(key)) { if (key.startsWith(SEARCHED)) forget.run(no); else settle.run(no) }
  out.still = out.still.filter(l => !been.has(companyKey(l.company)))
  if (phrases.length) out.still = out.still.filter(l => (l.says = saidOf(phrases, l)).length >= enough)
  const asked = hunt.rules().titles, unnamed = (l: Listing): boolean => asked.length > 0 && titleAt(l.role, asked) < 0 && !broader(l.role, asked)
  if (phrases.length) for (const l of [...out.still, ...ranked.map(r => r.l)]) l.unnamed = unnamed(l)
  const showing = hunt.db.prepare('update seen set open = 1 where posting_key = ? returning rowid as no')
  const resume = hunt.resume(), tries = hunt.triesAt(), tried = (l: Listing): number => Math.min(2, tries.get(companyKey(l.company)) ?? 0)
  const days = (l: Listing): number => (l.posted === null ? (l.aged ? 2 * OLD_AFTER : 0) : ageOf(l.posted, hunt.now()).days), stale = (l: Listing): number => Number(days(l) > 365), fade = (l: Listing): number => 0.5 ** (Math.max(0, days(l) - OLD_AFTER) / 180)
  let of = fade
  if (resume) {
    const close = closeness(resume.text, [...ranked.map(r => r.l), ...out.still], [...sample.values()].flat()), middle = [...close.values()].sort((a, b) => a - b)[close.size >> 1] ?? 0
    const lacks = new Map([...ranked.map(r => r.l), ...out.still].map(l => [l.key, l.text ? notOnResume(resume.text, l.text) : []]))
    for (const l of [...ranked.map(r => r.l), ...out.still]) l.lacks = lacks.get(l.key)!
    of = l => (close.get(l.key) ?? middle) * 0.6 ** Math.min(3, lacks.get(l.key)!.filter(x => x !== 'Excel').length) * 0.5 ** tried(l) * fade(l) * (willing(l) ? 1.6 : 1) * 2 ** (l.says?.length ?? 0)
    out.by_resume = true
    out.words = rarestOnResume(resume.text, [...sample.values()].flat().map(t => t.text ?? ''))
    ranked.sort((a, b) => stale(a.l) - stale(b.l) || Math.floor(a.rank / 100) - Math.floor(b.rank / 100) || of(b.l) - of(a.l))
    out.still.sort((a, b) => stale(a) - stale(b) || of(b) - of(a))
  }
  else ranked.sort((a, b) => stale(a.l) - stale(b.l) || a.rank - b.rank || Number(willing(b.l)) - Number(willing(a.l)) || tried(a.l) - tried(b.l) || (b.l.posted ?? '').localeCompare(a.l.posted ?? ''))
  if (!q.again) for (const d of hunt.db.prepare('select same, spots from seen where same is not null and open = 0 and why is not null').all() as { same: string, spots: string }[]) done.set(d.same, new Set([...(done.get(d.same) ?? []), ...JSON.parse(d.spots) as string[]]))
  const near = (l: { place: string }): number => Number(home !== null && stateOf(l.place) === home), alone = (l: Listing, no: number | null): boolean => {
    const same = sameJob(l)
    if (same === null) return true
    if (!q.again && (settled.has(same) || done.get(same)?.has(fold(l.place)))) { if (no !== null) forget.run(no); out.seen_before++; return false }
    const first = firsts.get(same)
    if (!first) { firsts.set(same, l); return true }
    if (l.place !== first.place && !first.also?.some(a => a.place === l.place)) (first.also ??= []).push({ place: l.place, url: l.url })
    if (no !== null) forget.run(no)
    out.left_out[COPIES] = (out.left_out[COPIES] ?? 0) + 1
    return false
  }
  out.still = out.still.filter(l => alone(l, l.no))
  const nearest = new Set([...ranked].sort((a, b) => near(b.l) - near(a.l)).filter(r => alone(r.l, null)).map(r => r.l))
  ranked.splice(0, ranked.length, ...ranked.filter(r => nearest.has(r.l)))
  for (const l of firsts.values()) l.also?.sort((a, b) => near(b) - near(a))
  if (!q.again) {
    const most = hunt.rules().per_company, at = new Map<string, number>(), held = new Map<string, number>()
    const room = (l: Listing): boolean => { const k = companyKey(l.company), n = (at.get(k) ?? 0) + 1; at.set(k, n); if (n > most) held.set(l.company, (held.get(l.company) ?? 0) + 1); return n <= most }
    const pile = [...out.still.map(l => ({ l, no: l.no as number | null })), ...ranked.map(r => ({ l: r.l, no: null }))].sort((a, b) => stale(a.l) - stale(b.l) || of(b.l) - of(a.l)), stay = new Set(pile.filter((x) => { const ok = room(x.l); if (!ok && x.no !== null) forget.run(x.no); return ok }).map(x => x.l.key))
    out.still = out.still.filter(l => stay.has(l.key)); ranked.splice(0, ranked.length, ...ranked.filter(r => stay.has(r.l.key)))
    out.held = [...held].map(([company, jobs]) => ({ company, jobs })).sort((a, b) => b.jobs - a.jobs)
  }
  if (only) out.still = out.still.filter(l => titleAt(l.role, only) >= 0)
  if (q.undecided) {
    const forms = await formsOf(hunt, out.still, get), none = (l: Listing): boolean => l.form !== undefined && !l.form.theirs && l.form.need.length === 0
    out.still = out.still.filter((l) => { const f = forms.get(l.key); if (f === 'closed') settle.run(l.no); else if (f) l.form = f; return f !== 'closed' })
    out.ready = out.still.filter(none).map(l => l.no)
  }
  const room = q.undecided ? 0 : q.titles || phrases.length ? q.limit : Math.max(Math.ceil(q.limit / 2), q.limit - out.still.length), bring = ranked.slice(0, room), undecidedAll = out.still.length
  out.still = out.still.slice(0, q.limit - bring.length); out.waiting = undecidedAll - out.still.length
  const spots = hunt.db.prepare('select spots from seen where posting_key = ?'), covers = (l: Listing): void => { const same = sameJob(l), all = same ? firsts.get(same) : undefined; if (all) mark.run(same, JSON.stringify([...new Set([...JSON.parse((spots.get(l.key) as { spots: string | null } | undefined)?.spots ?? '[]') as string[], fold(l.place), ...(l.also ?? []).slice(0, PLACES_NAMED).map(a => fold(a.place))])]), l.key) }
  out.still.forEach(covers)
  for (const { l, broader: wider } of bring) {
    rememberPosted(hunt, l)
    if (l.text) read.set(l.key, l.text)
    covers(l)
    const { no } = showing.get(l.key) as { no: number }, j = jobAt.get(l.key) as { id: number, stage: string } | undefined
    out.found.push({ ...l, no, known: j ? `job #${j.id}, ${j.stage}` : hunt.twin(l.company, l.role), broader: wider })
  }
  out.tried = [...out.still, ...out.found].filter(l => tried(l) > 0).length
  out.near = q.undecided ? [] : nearTitles([...passed.values()], titles).filter(n => q.again || !isSeen.get(`title:${n.title}`)).slice(0, 12)
  for (const n of out.near) hunt.db.prepare('insert or ignore into seen (posting_key, first_seen) values (?, ?)').run(`title:${n.title}`, hunt.now().toISOString())
  out.left_out['over the limit, shown next time'] = ranked.length - bring.length
  if (!q.undecided && !q.titles && !phrases.length && !q.new_employers) hunt.scanned()
  for (const k of Object.keys(out.left_out)) if (out.left_out[k] === 0) delete out.left_out[k]
  return out
}

const ASHBY_FORM = 'query ApiJobPosting($organizationHostedJobsPageName: String!, $jobPostingId: String!) { jobPosting(organizationHostedJobsPageName: $organizationHostedJobsPageName, jobPostingId: $jobPostingId) { title descriptionHtml applicationLimitCalloutHtml applicationForm { sections { title descriptionHtml fieldEntries { ... on FormFieldEntry { isRequired descriptionHtml field } } } } } }'

/** Boxes Greenhouse draws at the foot of a form and leaves out of its list of questions. */
function consents(d: any): FormQuestion[] {
  const on = (k: string) => (d.data_compliance ?? []).some((c: any) => c[k] === true), kept = (d.data_compliance ?? []).find((c: any) => c.retention_period)?.retention_period, who = d.company_name ?? 'the company'
  const box = (question: string): FormQuestion => ({ question, note: 'The words on the page may differ a little. Go by those.', required: true, kind: 'checkbox', choices: ['I consent'] })
  return [
    ...(on('requires_consent') || on('requires_processing_consent') ? [box(`I consent to ${who} collecting, storing, and processing my personal data for this application`)] : []),
    ...(on('requires_retention_consent') ? [box(`I consent to ${who} keeping my personal data${kept ? ` for ${kept} days` : ''} to consider me for other jobs`)] : []),
    ...(on('demographic_data_consent_applies') ? [box(`I consent to ${who} collecting, storing, and processing my responses to the demographic data surveys above`)] : []),
  ]
}
/** Boxes every Workable form has, that nobody has to fill in. */
const SPARE = new Set(['headline', 'avatar', 'summary'])
async function workableForm(get: Fetch, at: string, about: string): Promise<Form> {
  const [form, post] = await Promise.all([json(get, at), json(get, about)])
  if (form === null || post === null) return { open: false }
  const fields = form.flatMap((s: any) => s.fields).filter((f: any) => f.type !== 'group' && (f.required || !SPARE.has(f.id))), text = [post.description, post.requirements ?? post.requirementsSection, post.benefits ?? post.benefitsSection].map(x => plain(x ?? '')).join('\n')
  const questions = fields.map((f: any): FormQuestion => ({ question: plain(f.label ?? ''), note: f.id === 'phone' ? null : under(f.helper), required: f.required === true, kind: f.type, choices: f.type === 'boolean' ? ['Yes', 'No'] : (f.options ?? []).map((o: any) => String(o.value)) }))
  return { open: true, title: post.title, questions, limits: limitsIn(text), mail: mailInstead(text), ai: aiRules([text, ...questions.map((q: FormQuestion) => `${q.question}\n${q.note ?? ''}`)].join('\n')) }
}
const attr = (s: string): string => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
async function leverForm(get: Fetch, p: Posting): Promise<Form | null> {
  await leverTurn()
  const d = await json(get, `https://api.lever.co/v0/postings/${enc(p.board)}/${enc(p.id)}?mode=json`)
  await leverTurn()
  const res = await get(`https://jobs.lever.co/${enc(p.board)}/${enc(p.id)}/apply`, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'Mozilla/5.0 (job-hunter-mcp)' } })
  if (d === null) return res.status === 404 || res.status === 410 ? { open: false } : null
  const html = res.ok ? await res.text() : ''
  if (!html.includes('application-label')) return null
  const standard = [...(html.split('data-qa="additional-cards"')[0] ?? '').matchAll(/<div class="application-label[^"]*">([\s\S]*?)<\/div>/g)].map((m): FormQuestion => {
    const label = plain(m[1]!).replace(/✱/g, '').trim()
    return { question: label, required: m[1]!.includes('✱'), kind: FILE.test(label) ? 'file' : 'text', choices: [] }
  })
  const parsed = [...html.matchAll(/<input\b[^>]*\[baseTemplate\][^>]*>/g)].map((m) => { const v = /\bvalue="([^"]*)"/.exec(m[0]); try { return v ? JSON.parse(attr(v[1]!)) : null } catch { return null } })
  if (parsed.some(c => c === null) || (html.includes('data-qa="additional-cards"') && parsed.length === 0)) return null
  const told = parsed.map((c: any) => String(c.instructions ?? '')).filter(Boolean).map(plain)
  const cards = parsed.flatMap((c: any) => (c.fields ?? []) as any[]).map((f): FormQuestion => ({ question: plain(String(f.text ?? '')), note: f.description ? plain(String(f.description)) : null, required: f.required === true, kind: String(f.type ?? 'text').replace(/-/g, ' '), choices: (f.options ?? []).map((o: any) => String(o.text)) }))
  const text = [d.descriptionPlain ?? '', ...(d.lists ?? []).map((l: any) => `${l.text}\n${plain(l.content ?? '')}`), d.additionalPlain ?? ''].join('\n')
  return { open: true, title: d.text, questions: [...standard, ...cards], limits: limitsIn(text), mail: mailInstead(text), ai: aiRules([text, ...told, ...cards.map(q => `${q.question}\n${q.note ?? ''}`)].join('\n')) }
}
export async function readForm(p: Posting | string, get: Fetch = fetch): Promise<Form | null> {
  if (typeof p === 'string') return workableForm(get, `https://jobs.workable.com/api/v1/jobs/${enc(p)}/form`, `https://jobs.workable.com/api/v1/jobs/${enc(p)}`)
  if (p.ats === 'greenhouse') {
    const d = await json(get, `https://boards-api.greenhouse.io/v1/boards/${enc(p.board)}/jobs/${enc(p.id)}?questions=true`)
    if (d === null) return { open: false }
    const ask = [...(d.questions ?? []), ...(d.location_questions ?? [])]
    const questions = ask.map((q: any): FormQuestion => ({ question: plain(q.label ?? ''), note: under(q.description), required: q.required === true, kind: String(q.fields?.[0]?.type ?? 'text').replace(/^(input_|multi_value_)/, '').replace(/_/g, ' '), choices: (q.fields?.[0]?.values ?? []).map((v: any) => String(v.label)) })).concat(consents(d))
    if (d.education === 'education_required') questions.push({ question: 'School', note: 'In a part of its own called Education', required: true, kind: 'a list of schools', choices: [] })
    return { open: true, title: d.title, questions, limits: limitsIn(plain(d.content ?? '')), mail: mailInstead(plain(d.content ?? '')), ai: aiRules([plain(d.content ?? ''), ...ask.map((q: any) => `${plain(q.label ?? '')}\n${plain(q.description ?? '')}`)].join('\n')) }
  }
  if (p.ats === 'ashby') {
    const d = await json(get, 'https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ operationName: 'ApiJobPosting', variables: { organizationHostedJobsPageName: p.board, jobPostingId: p.id }, query: ASHBY_FORM }) })
    const post = d?.data?.jobPosting
    if (!post) return { open: false }
    const entries = post.applicationForm.sections.flatMap((s: any) => s.fieldEntries)
    const questions = entries.map((e: any): FormQuestion => ({ question: plain(e.field?.title ?? ''), note: under(e.descriptionHtml), required: e.isRequired === true, kind: String(e.field?.type ?? 'text').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(), choices: (e.field?.selectableValues ?? []).map((v: any) => String(v.label)) }))
    return { open: true, title: post.title, questions, limits: limitsIn(`${plain(post.applicationLimitCalloutHtml ?? '')}\n${plain(post.descriptionHtml ?? '')}`), mail: mailInstead(plain(post.descriptionHtml ?? '')), ai: aiRules([plain(post.descriptionHtml ?? ''), ...post.applicationForm.sections.map((s: any) => plain(s.descriptionHtml ?? '')), ...entries.map((e: any) => `${plain(e.field?.title ?? '')}\n${plain(e.descriptionHtml ?? '')}`)].join('\n')) }
  }
  if (p.ats === 'workable') return workableForm(get, `https://apply.workable.com/api/v1/jobs/${enc(p.id)}/form`, `https://apply.workable.com/api/v2/accounts/${enc(p.board)}/jobs/${enc(p.id)}`)
  if (p.ats === 'lever') return leverForm(get, p)
  return null
}

const HEARD = /\bhow did you (first )?(hear|learn|find)\b|\bwhere did you (first )?(hear|learn|find)\b/i
const FILE = /\b(resume|cv|curriculum vitae|cover letter)\b/i
type Match = { answer: string | null, from: string | null, sure: boolean }
const WHERE = /\b((in|from|out of|at|into)[- ]?(the |our |an |one of our )?(\w+ ){0,4}offices?|on[- ]?site|in[- ]?person|hybrids?(?! (approach|solution|cloud|app|mobile|search|retrieval|architecture|infrastructure|system|algorithm|method|combination|of)s?\b)|commut(e|ing)|relocat\w*|days? ?(a|per|\/) ?week)\b/i, AWAY = /\b(customers?|clients?|interviews?|travel)\b/i
const LIVES = /\b(do you (currently )?(live|reside)|are you (currently )?(based|located|living|residing))\b(?!.{0,40}\b(united states|u\.?s\.?a?|country)\b)/i
export function asksWhere(question: string): 'work' | 'live' | null {
  if (/^(which|what)\b/i.test(question.trim())) return null
  if (WHERE.test(question) && (!AWAY.test(question) || /\b(relocat\w*|days? ?(a|per|\/) ?week)\b/i.test(question))) return 'work'
  return LIVES.test(question) ? 'live' : null
}
export type Hint = { say: string, theirs: boolean, trap?: true, sibling?: true, filmed?: true, waiting?: number }
const ONCE = 'Before the first one, ask them once with ask_person: "May your agent tick the usual boxes for you?", with the choices "Yes" and "Show me each one"'
const agreeing = (may: boolean | null, what: string): string => (may === false ? `ASK THEM. They want to see each statement before you agree to it, so give them its words: ${what}` : `${what}. Read all of it, agree only if it is true of them, and ask them about anything unusual. ${may === null ? ONCE : 'They said you may tick the usual ones'}. Put its words in told when you log it`)
const LATEST = /^(what is |who is |please (list|provide|enter|share) )?(your |the name of your )?(most recent|current|last|present|current or most recent|most recent or current|most recent current)( or (most recent|current|last|previous))? (employer|company|job title|title|position|role|job)( name)?( here)?$|^current company name$/
const WORKED = /\b(employ(ed|ee|ment)|work(ed|ing)?)\b/, NOT_THEM = /\b(appl(y|ied|ications?)|assess\w*|relati(ve|on)\w*|relationship|family|spouse|partner|refer\w*|know|anyone|years|experience|engage|authori\w+|legally|eligib\w+|sponsor\w*|willing|interview\w*|essential functions|compete|clearance|outside|government|procurement|official)\b/
const FILMED = /\b(record|film|upload|include|share|send|submit|link to|link of)\b[^.?]{0,40}\b(a |an |your )?(short |brief |quick )?(\d+[- ]?(second|minute|min)s? )?(loom|video|voice (recording|memo|note)|screen ?recording|walkthrough video)\b|\b(loom|video) (link|walkthrough|introduction|intro|recording)\b|\brecord (a|an|your)\b[^.?]{0,30}\b(video|walkthrough|introduction|intro)\b/i
const WEIGHTY = /\b(arbitrat\w+|facial|voiceprint|biometric\w*|record(ing)?|transcrib\w+)\b/i
const OWN = /\b(my|your) own (work|ideas|words|writing|thoughts|answers|voice)\b|\b(without|not) (the )?(use|us(e|ing)|help|assistance) ?(of )?(any )?(generative )?(ai|chatgpt)\b/i
const AI_IS = String.raw`(?:ai|a\.i\.|artificial intelligence|chat ?gpt|gpt|claude|gemini|copilot|llms?|language models?)`, says = (x: string): RegExp => new RegExp(x.replaceAll('AI_IS', AI_IS), 'i')
const TRAP = says(String.raw`\bif you(?:.re| are) (?:an? )?(?:AI_IS|bot|automated)\b(?! ?(?:\w+ )?(?:engineer|research|develop|scien|profession|expert|enthusias|special|practition|native|lead|user|fan))|\bif you(?:.re| are) using (?:an? )?(?:AI_IS|automated|bots?)\b[^.?]{0,40}\b(?:fill|complet|apply|submit|answer)|\b(?:AI_IS|automated) (?:agents?|systems?|models?|bots?|assistants?|applicants?)\s*:|\bfor (?:AI_IS|bots?)(?: \w+)? only\b`)
const THIS_FORM = /\b(this|these|those|your|the|any part of your) (job )?(application(?!s? (develop|secur|engineer|architect|perform|support|design))|answers?|responses?|cover letter|r[eé]sum[eé]|(application )?materials)\b/i
const THEY_USE = says(String.raw`\b(?:we|our|us)\b[^.?]{0,60}\bAI_IS\b|\bAI_IS\b[^.?]{0,60}\b(?:review|screen|evaluat|assess|process|score|rank)`), HELPED = says(String.raw`\b(?:use|used|using|writ\w+|wrote|complet\w+|prepar\w+|generat\w+|creat\w+|help\w*|assist\w*)\b[^.?]{0,70}\bAI_IS\b|\bAI_IS\b[^.?]{0,40}\b(?:use|used|using|writ\w+|wrote|complet\w+|prepar\w+|generat\w+|creat\w+|help\w*|assist\w*)\b`)
const NO_AI = says(String.raw`\b(?:without|not(?! limited)|no|prohibited|never)\b[^.]{0,90}\bAI_IS\b|\bAI_IS\b[^.]{0,90}\b(?:prohibited|not (?:allowed|permitted|used))\b|\b(?:complet|prepar|written|wr[io]te)\w*\b[^.]{0,30}\bby me (?:personally|alone)\b|\bnot by (?:a|any) third.part`), BY_HAND = says(String.raw`\b(?:do not|don.?t|never|avoid|refrain from) (?:us\w+|rely\w*)\b[^.?]{0,30}\bAI_IS\b|\bwithout (?:any |the )?(?:use of |using |help (?:of|from) )?AI_IS\b|\bAI_IS[- ](?:assisted|generated|written)\b[^.?]{0,80}\b(?:omit|reject|disqualif|discard|ignored|removed|not (?:be )?(?:consider|accept|read))`)
const ONCE_AI = 'Ask them once with ask_person: "When a form asks if AI helped, may your agent say it did?", with the choices "Yes, say so" and "Ask me each time"'
const aboutAi = (tell: boolean | null): string => `${tell ? 'They said you may say AI helped.' : 'ASK THEM before you answer.'} Answer for exactly what it asks about. You are filling this in, so AI helped with the application. A letter, answer or resume counts if any AI wrote or changed it. If you don't know, ask them. Check which way it asks: for "without AI?", the true answer is No.${tell === null ? ` ${ONCE_AI}` : ''}`
const ownWork = (tell: boolean | null, no: string | undefined): string => `ASK THEM. It says the application is their own work, or that no AI was used in it or will be in the interviews. Give them its words. Never agree to it for them: you are filling this in, and an AI may have changed the resume before you. Only they can promise anything about interviews. Show them what you wrote, and they choose: ${no ? `answer "${no.slice(0, 80)}" and say in the letter what AI did, or` : 'tell the employer what AI did, if there is room for it, or'} write all of it again themselves, resume included, then fill in and send the form themselves${tell === null ? `. ${ONCE_AI}` : ''}`
function aiHint(q: FormQuestion, tell: boolean | null): Hint | null {
  const boxes = q.choices.map(b => ({ b, f: fold(b) })), whole = `${q.question}\n${q.note ?? ''}`
  if (TRAP.test(whole)) return { theirs: true, trap: true, say: 'THIS ONE IS THEIRS. It is written to catch a program filling this in, and you are one. Don\'t fill in any part of this form, and never type what it asks for. They asked anyone filling it in by machine to say so, and filling in the rest while leaving this blank would hide that. Give the whole form to them with save_jobs hand_over, and tell them what this question says' }
  if (boxes.some(x => /\bhuman\b/.test(x.f)) && boxes.some(x => /\b(ai|bot|automated)\b/.test(x.f))) return { theirs: true, say: 'THIS ONE IS THEIRS. It asks whether a person or a program is filling this in, so the person answers it themselves. Never tick it for them' }
  if ((OWN.test(whole) || NO_AI.test(whole)) && (boxes.length === 1 || agrees(whole))) return { theirs: false, say: ownWork(tell, boxes.find(x => /^no\b/.test(x.f))?.b) }
  if (THIS_FORM.test(q.question) && HELPED.test(q.question) && !THEY_USE.test(q.question)) return { theirs: false, say: aboutAi(tell) }
  return boxes.length === 0 && BY_HAND.test(whole) ? { theirs: false, say: 'ASK THEM to write this one. It asks for an answer with no AI in it, so never draft it or tidy it. Give them the question with ask_person, and put in their words exactly as they wrote them' } : null
}
const COUNTED: Record<string, number> = { one: 1, two: 2, three: 3, six: 6, nine: 9, twelve: 12, eighteen: 18 }, LENGTH: Record<string, number> = { day: 1, week: 7, month: 30.5, year: 365.25 }
/** "Have you applied here before?" is in the hunt, so it is answered from there and never from the resume. */
export function beforeHint(hunt: Hunt, q: FormQuestion, company: string | null): Hint | null {
  const asked = fold(q.question), them = company === null ? '' : words(company)[0] ?? '', kind = beenHere(q.question), met = kind === 'interviewed'
  if (company === null || kind === null || !(words(asked).includes(them) || /\b(here|us|our|this company|this organi[sz]ation|before|previously|in the past)\b/.test(asked))) return null
  const boxes = q.choices.map(b => ({ b, f: fold(b) })), box = (yes: boolean) => { const at = boxes.filter(x => (yes ? /^yes\b/ : /^no\b/).test(x.f)); return at.length === 1 ? `, so "${at[0]!.b.slice(0, 80)}"` : '' }
  const span = /\b(\d+|one|two|three|six|nine|twelve|eighteen)? ?(day|week|month|year)s?\b/.exec(asked), days = span ? (span[1] ? COUNTED[span[1]] ?? Number(span[1]) : 1) * LENGTH[span[2]!]! : null
  const all = hunt.db.prepare(`select j.role, ${met ? "(select max(at) from events e where e.job_id = j.id and e.kind = 'interviewed')" : 'j.applied_at'} as at from jobs j where j.company_key = ? and ${met ? "exists (select 1 from events e where e.job_id = j.id and e.kind = 'interviewed')" : "(j.applied_at is not null or j.stage = 'applied')"} order by at desc`).all(companyKey(company)) as { role: string, at: string | null }[]
  const from = days === null ? '' : new Date(hunt.now().getTime() - days * 86_400_000).toISOString(), lately = all.filter(j => j.at === null || j.at >= from), line = (j: { role: string, at: string | null }) => `${j.role}, ${j.at ? localDate(new Date(j.at), hunt.rules().time_zone) : 'on a day nobody wrote down'}`
  if (lately.length) return { theirs: false, say: `Yes${box(true)}. ${met ? 'They interviewed there' : 'Sent to them'}: ${lately.slice(0, 3).map(line).join('; ')}` }
  if (all.length) return { theirs: false, say: `No${box(false)}. The last one was ${line(all[0]!)}, longer ago than the ${span![0].trim()} they ask about` }
  const first = (hunt.db.prepare('select min(applied_at) at from jobs').get() as { at: string | null }).at
  const did = met ? 'interviewed' : 'applied'
  if (days !== null && first !== null && from >= first) return { theirs: false, say: `No${box(false)}. Nothing here says they ${did} there, and this hunt covers the whole ${span![0].trim()} they ask about` }
  return { theirs: false, say: `ASK THEM. Nothing here says they ${did} there, but this hunt ${first ? `only goes back to ${localDate(new Date(first), hunt.rules().time_zone)}` : 'is new'}, and the form asks about ${days === null ? 'any time' : 'longer than that'}. Ask once with ask_person, and save the answer with job, so it's used for this company only. Never answer No from these records alone` }
}
const NEVER = /^(no\b|none\b|never\b|not (an? )?\b|i have (not|never)\b|i am not\b|n ?a$)/
export function hintFor(q: FormQuestion, company: string | null, resume: string | null, may: boolean | null = null, tell: boolean | null = null): Hint | null {
  const asked = fold(q.question), boxes = q.choices.map(b => ({ b, f: fold(b) }))
  const ai = aiHint(q, tell)
  if (ai) return ai
  if (FILMED.test(q.question)) return { theirs: true, filmed: true, say: 'THEY RECORD THIS ONE. It asks for a video or recording of them, which no agent can make for them. Don\'t fill it or send the form. Tell them what it asks for, word for word, and how long it should be, and help them plan what to say' }
  if (WEIGHTY.test(q.question) && (boxes.length === 1 || agrees(q.question))) return { theirs: false, say: 'ASK THEM. It gives something up: being recorded, a face or voice scan, or going to court. Show them the words first' }
  if (boxes.length === 1) return { theirs: false, say: agreeing(may, `one box, "${boxes[0]!.b.slice(0, 80)}"`) }
  if (LATEST.test(asked)) return { theirs: false, say: 'on their resume, the job at the top' }
  const them = company === null ? '' : words(company)[0] ?? ''
  if (resume !== null && them.length > 2 && WORKED.test(asked) && !NOT_THEM.test(asked) && /^(have|are|were|did|do) you\b/.test(asked) && (words(asked).includes(them) || /\b(here|with us|for us|this company|our company)\b/.test(asked))) {
    if (named(resume, company!) && (resume.match(new RegExp(`\\b${company!.replace(/[^\p{L}\p{N} ]/gu, '.')}\\b`, 'giu')) ?? ['A']).some(x => /^[^\p{Ll}]/u.test(x))) return { theirs: false, say: `their resume names ${company}, so read it and answer from that` }
    const no = boxes.filter(x => NEVER.test(x.f))
    return { theirs: false, say: `No. Their resume doesn't name ${company}${no.length === 1 ? `, so "${no[0]!.b.slice(0, 80)}"` : ''}` }
  }
  return agrees(q.question) && (boxes.length === 0 || boxes.some(x => /^(yes|i (agree|acknowledge|confirm|consent|accept)|agree|acknowledge|confirm|accept)/.test(x.f))) && q.question.length > 25 && !/\?\s*\*?$/.test(q.question.trim()) ? { theirs: false, say: agreeing(may, 'a statement to agree to') } : null
}
/** They are asked in a whole sentence, and the form says "Pronouns". */
function covers(put: string, q: FormQuestion): boolean {
  const asked = new Set(words(q.question)), said = new Set(words(put)), within = (a: Set<string>, b: Set<string>) => a.size > 0 && [...a].every(w => b.has(w))
  return !otherQuestion(q.question, put, q.choices.length > 0) && (likeness(put, q.question) >= 0.6 || within(asked, said) || (said.size > 1 && asked.size <= said.size * 5 && within(said, asked)))
}
/** A question already on their dashboard covers this one. Without it an agent picks "Decline" and calls it neutral. */
export function waitingOn(asks: { id: number, kind: string, question: string }[], q: FormQuestion): Hint | null {
  const on = asks.find(a => a.kind === 'question' && covers(a.question, q))
  if (!on) return null
  const out = q.choices.find(notSaying)
  if (!q.required) return { theirs: false, waiting: on.id, say: `LEAVE IT BLANK. Question #${on.id} is on their dashboard with no answer yet. Blank is the only choice that isn't theirs to make${out ? `, and "${out.slice(0, 80)}" is an answer` : ''}` }
  return { theirs: false, waiting: on.id, say: `WAIT FOR THEM. Question #${on.id}, "${on.question}", is on their dashboard with no answer yet. Don't answer this for them${out ? `, and don't pick "${out.slice(0, 80)}" in the meantime: that is an answer too` : ''}` }
}
export function matchForm(hunt: Hunt, questions: FormQuestion[], foundOn: string | null = null, company: string | null = null): (FormQuestion & Match & { file: boolean, box: string | null, hint: Hint | null })[] {
  const saved = hunt.answersFor(company), resume = hunt.resume()?.text ?? null, may = mayTick(saved), tell = mayTell(saved), asks = hunt.openAsks(), put = new Set(hunt.answeredSince('').filter(a => a.kind === 'question').map(a => a.question))
  const ours = (q: FormQuestion, about: string | null) => about !== null || !aboutThem(q.question, company)
  const zone = hunt.zoneDoubt() ? null : zoneSaid(hunt.rules().time_zone, hunt.now()), inZone = (q: FormQuestion): boolean => zone !== null && asksZone(fold(q.question)) && !saved.some(a => fold(a.question) === fold(q.question))
  const match = (q: FormQuestion): Match => {
    if (inZone(q)) return { answer: `${zone!.name} (${zone!.offset})`, from: 'the time zone in their rules', sure: true }
    if (foundOn && HEARD.test(q.question)) return { answer: foundOn, from: 'where this job was found', sure: true }
    const basic = basicAnswer(q.question, saved, landOf(hunt.rules()))
    if (basic !== undefined) return { answer: basic?.answer ?? null, from: basic?.from.question ?? null, sure: (basic?.sure ?? false) && ours(q, basic?.from.about ?? null) }
    const best = hunt.findAnswers(q.question, 0.5, 1, saved.filter(a => ours(q, a.about) && !otherQuestion(q.question, a.question, q.choices.length > 0)))[0] ?? saved.find(a => put.has(a.question) && ours(q, a.about) && covers(a.question, q))
    return { answer: best?.answer ?? null, from: best?.question ?? null, sure: best !== undefined && likeness(best.question, q.question) >= 0.8 }
  }
  return questions.filter(q => !/^(latitude|longitude)$/i.test(q.question.trim())).map((q) => {
    const file = FILE.test(q.question) && (q.kind === 'file' || q.question.length < 40), other = q.kind === 'file' && !file ? { theirs: false, say: q.required ? 'ASK THEM for this file, unless they gave you one for exactly this. Never put another of their files here, the resume included, and never make one, not even a page saying "available on request". If they\'d rather send that page, show it to them and get their yes before it goes' : 'Leave it out unless they gave you this file for forms like this one. Never use one you found online' } : null, before = file ? null : beforeHint(hunt, q, company), told = before?.say.startsWith('ASK') ? match(q) : null
    const settled = told !== null && told.sure && saved.some(a => a.question === told.from && a.about !== null), ai = file ? null : other ?? aiHint(q, tell) ?? (settled ? null : before), found = file || ai ? { answer: null, from: null, sure: false } : match(q), wait = file || ai || found.sure ? null : waitingOn(asks, q), m = wait ? { answer: null, from: null, sure: false } : found
    return { ...q, ...m, file, box: m.answer !== null && q.choices.length ? inZone(q) && !wait && !ai ? zoneBox(zone!, q.choices) : boxFor(m.answer, q.choices, m.sure) : null, hint: file || m.answer !== null ? null : ai ?? wait ?? hintFor(q, company, resume, may, tell) }
  })
}

export { postingOf }
