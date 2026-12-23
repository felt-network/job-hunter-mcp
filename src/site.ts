import { gunzipSync } from 'node:zlib'
import type { Hunt } from './hunt.ts'
import type { Fetch, Listing } from './boards.ts'
import { type Ats, boardOf, fold, type Pay, plain, postingKey, readPay } from './text.ts'

export const NAME = 'job-hunter-mcp', AGENT = `${NAME} (+https://github.com/felt-network/job-hunter-mcp)`
const MOST = { maps: 40, pages: 20, bytes: 30_000_000 }, GAP = 400, PATIENCE = 25_000
const NEVER = /(^|\.)(myworkdayjobs|workday|smartrecruiters|linkedin|indeed|glassdoor|ziprecruiter|monster|careerbuilder|snagajob|simplyhired|talent|jooble|google)\.com$/i
const WORKABLE_HYBRID = /^https:\/\/jobs\.workable\.com\/view\/[^/]+\/hybrid-/i
const PRIVATE = /^(localhost|[\d.]+|\[.*\])$|\.(local|internal|localhost|lan|home)$/i

export function siteHost(link: string): string | null {
  const u = URL.canParse(link) ? new URL(link) : null
  return u && u.protocol === 'https:' && u.port === '' && u.hostname.includes('.') && !PRIVATE.test(u.hostname) && !NEVER.test(u.hostname) ? u.hostname : null
}

const gaps = new Map<string, number>(), free = new Map<string, number>()
async function turn(host: string): Promise<void> {
  const now = Date.now(), at = Math.max(now, free.get(host) ?? 0)
  free.set(host, at + (gaps.get(host) ?? GAP))
  if (at > now) await new Promise(r => setTimeout(r, at - now))
}

async function words(get: Fetch, url: string): Promise<{ status: number, text: string, at: string }> {
  if (get === fetch) await turn(new URL(url).hostname)
  const res = await get(url, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': AGENT } })
  const at = res.url || url
  if (!res.ok) return { status: res.status, text: '', at }
  if (Number(res.headers.get('content-length') ?? 0) > MOST.bytes) throw new Error('its list of jobs is too big to read')
  const raw = new Uint8Array(await res.arrayBuffer()), body = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw, { maxOutputLength: MOST.bytes }) : raw
  return { status: res.status, text: new TextDecoder().decode(body), at }
}

export type Robots = { may: (url: string) => boolean, maps: string[], delay: number }
export function readRobots(text: string): Robots {
  const groups: { agents: string[], rules: { allow: boolean, path: string }[], delay: number }[] = [], maps: string[] = []
  let open = false
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(?:#.*)?$/i.exec(line)
    if (!m) continue
    const key = m[1]!.toLowerCase(), value = m[2]!
    if (key === 'sitemap') maps.push(value)
    else if (key === 'user-agent') { if (!open) groups.push({ agents: [], rules: [], delay: 0 }); groups.at(-1)!.agents.push(value.toLowerCase()); open = true }
    else if (key === 'crawl-delay') { open = false; if (groups.length) groups.at(-1)!.delay = Number(value) || 0 }
    else if (key === 'allow' || key === 'disallow') { open = false; if (value && groups.length) groups.at(-1)!.rules.push({ allow: key === 'allow', path: value }) }
  }
  const named = groups.filter(g => g.agents.some(a => a !== '*' && NAME.startsWith(a))), ours = named.length ? named : groups.filter(g => g.agents.includes('*')), rules = ours.flatMap(g => g.rules)
  const hits = (path: string, at: string): boolean => new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`).test(at)
  return { maps, delay: Math.max(0, ...ours.map(g => g.delay)), may: (url) => {
    const u = new URL(url), at = u.pathname + u.search
    const best = rules.filter(r => hits(r.path, at)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0]
    return best?.allow ?? true
  } }
}

async function robotsOf(get: Fetch, host: string): Promise<Robots> {
  const { status, text } = await words(get, `https://${host}/robots.txt`)
  if (status >= 400 && status !== 404 && status !== 410) throw new Error(`it doesn't let programs in (answered ${status})`)
  const robots = readRobots(text)
  if (robots.delay * 1000 > GAP) { gaps.set(host, robots.delay * 1000); free.set(host, Date.now() + robots.delay * 1000) }
  return robots
}

const family = (host: string): string => host.split('.').slice(/\.(co|com|org|net|gov|ac)\.[a-z]{2}$/.test(host) ? -3 : -2).join('.')
const JOB = /\/(jobs?|job-?details?|positions?|openings?|vacanc(y|ies)|requisitions?)\//i
const OTHER_MAP = /(^|[/_-])(posts?|pages?|categor(y|ies)|tags?|authors?|articles?|blogs?|news|events?|images?|videos?|locations?|search)([._-]|$)|[-_](?!en)[a-z]{2}([-_][a-z]{2})?\.xml/i
const FOREIGN = /^\/(?!(en|us|uk|gb|ca|au|ie|nz)\b)[a-z]{2}([-_][a-z]{2})?\//i
const ID = /^(?=.*\d)[\da-f-]{8,}$|^[a-z]{0,6}-?\d[\d-]*$|^[a-z]{2,10}\d{6,}[a-z]*$/i, NOT_A_TITLE = /^([a-z]{2}([-_][a-z]{2})?|global|search|careers?|join-us|all|apply|details?)$/i
const linkWords = (url: string): string => new URL(url).pathname.split('/').filter(x => x && !ID.test(x) && !NOT_A_TITLE.test(x) && !JOB.test(`/${x}/`)).map(x => { try { return decodeURIComponent(x) } catch { return x } }).join(' ').replace(/[-_+.,]+/g, ' ')

type Links = { links: string[], may: (url: string) => Promise<boolean> }
const FRESH = 6 * 3_600_000, lately = new WeakMap<Fetch, Map<string, { at: number, got: Promise<Links> }>>()
export async function siteLinks(get: Fetch, host: string): Promise<Links> {
  const mine = lately.get(get) ?? lately.set(get, new Map()).get(get)!, last = mine.get(host)
  if (last && Date.now() - last.at < FRESH) return last.got
  const got = readLinks(get, host)
  mine.set(host, { at: Date.now(), got }); got.catch(() => mine.delete(host))
  return got
}
async function readLinks(get: Fetch, host: string): Promise<Links> {
  const known = new Map<string, Promise<Robots>>(), robots = (h: string) => known.get(h) ?? known.set(h, robotsOf(get, h)).get(h)!
  const may = async (url: string): Promise<boolean> => siteHost(url) !== null && family(new URL(url).hostname) === family(host) && (await robots(new URL(url).hostname)).may(url)
  const todo = (await robots(host)).maps, seen = new Set<string>(), links = new Map<string, { url: string, at: string }>()
  if (todo.length === 0) todo.push(`https://${host}/sitemap.xml`)
  while (todo.length && seen.size < MOST.maps) {
    const map = todo.shift()!
    if (seen.has(map) || !await may(map)) continue
    seen.add(map)
    const { text } = await words(get, map)
    const inside = [...text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)(?:(?!<loc>)[\s\S])*?(?:<lastmod>\s*([^<\s]+)|<\/(?:url|sitemap)>)/g)].map(m => ({ url: plain(m[1]!), at: m[2] ?? '' })).filter(u => URL.canParse(u.url))
    if (/<sitemapindex/i.test(text)) todo.push(...inside.map(u => u.url).filter(u => !OTHER_MAP.test(new URL(u).pathname)))
    else for (const u of inside) {
      const path = new URL(u.url).pathname, no = path.split('/').findLast(x => ID.test(x) && /(\D*\d){4}/.test(x)) ?? path, other = links.get(no)
      if (JOB.test(path) && /\d/.test(path) && (!other || (FOREIGN.test(new URL(other.url).pathname) && !FOREIGN.test(path)))) links.set(no, u)
    }
  }
  return { links: [...links.values()].sort((a, b) => b.at.localeCompare(a.at)).map(l => l.url), may }
}

function* postings(x: unknown): Generator<any> {
  if (Array.isArray(x)) for (const y of x) yield* postings(y)
  else if (x && typeof x === 'object') { if ([(x as any)['@type']].flat().includes('JobPosting')) yield x; else for (const y of Object.values(x)) yield* postings(y) }
}
const some = (x: unknown): string | null => (typeof x === 'string' || typeof x === 'number') && String(x).trim() ? plain(String(x)) : null
const day = (x: unknown): string | null => { const t = Date.parse(some(x) ?? ''); return Number.isNaN(t) ? null : new Date(t).toISOString() }
function payOf(b: any): Pay | null {
  const v = b?.value ?? {}, per = /hour/i.test(v.unitText ?? b?.unitText ?? '') ? 'hour' : /year|annual/i.test(v.unitText ?? b?.unitText ?? '') ? 'year' : null
  const low = Number(v.minValue ?? v.value ?? (typeof v === 'object' ? NaN : v)), high = Number(v.maxValue ?? low)
  return per && low > 0 && high >= low ? { min: low, max: high, currency: some(b.currency ?? v.currency) ?? 'USD', per } : null
}
function under(html: string, name: string): string | null {
  const m = new RegExp(`<([a-z0-9]+)\\b[^>]*\\bitemprop=["']${name}["'][^>]*>`, 'i').exec(html)
  if (!m) return null
  const set = /\bcontent=(?:"([^"]*)"|'([^']*)')/i.exec(m[0]), from = m.index + m[0].length
  if (set) return set[1] ?? set[2]!
  let deep = 1
  for (const t of html.slice(from).matchAll(new RegExp(`<(/?)${m[1]}\\b[^>]*>`, 'gi'))) if ((deep += t[1] ? -1 : 1) === 0) return html.slice(from, from + t.index)
  return null
}
function older(html: string): object | null {
  const at = html.search(/itemtype=["']https?:\/\/schema\.org\/JobPosting["']/i)
  if (at < 0) return null
  const part = html.slice(at), get = (name: string) => under(part, name)
  return { title: get('title'), description: get('description'), datePosted: get('datePosted'), validThrough: get('validThrough') ?? undefined, hiringOrganization: under(get('hiringOrganization') ?? '', 'name') ?? get('hiringOrganization'), jobLocationType: get('jobLocationType'), jobLocation: { address: { addressLocality: get('addressLocality'), addressRegion: get('addressRegion'), addressCountry: get('addressCountry') } } }
}
function* marked(html: string): Generator<any> {
  for (const m of html.matchAll(/<script[^>]*application\/ld(?:\+|&#x2b;|&#43;)json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { yield* postings(JSON.parse(m[1]!.replace(/[\u0000-\u001f]+/g, ' '))) } catch { continue }
  }
  const old = older(html)
  if (old) yield old
}
export function fromPage(html: string, url: string, now: Date): Listing | null {
  for (const j of marked(html)) {
    const role = some(j.title), text = some(j.description), ends = Date.parse(j.validThrough ?? '')
    if (!role || !text || ends < now.getTime()) continue
    const at = [j.jobLocation].flat().map((l: any) => l?.address).map((a: any) => typeof a === 'string' ? a : [some(a?.addressLocality), some(a?.addressRegion?.name ?? a?.addressRegion)].filter(Boolean).join(', ') || some(a?.addressCountry?.name ?? a?.addressCountry) || '').filter(Boolean)
    const pay = payOf(j.baseSalary), said = readPay(text)
    return { key: postingKey(url), company: some(j.hiringOrganization?.name ?? j.hiringOrganization) ?? family(new URL(url).hostname), role, url, place: [...new Set(at)].join(' / '), remote: !WORKABLE_HYBRID.test(url) && /telecommute/i.test(String(j.jobLocationType ?? '')) ? true : null, posted: day(j.datePosted), pay: pay && said && pay.min === pay.max && said.per === pay.per && said.min === pay.min ? said : pay ?? said, text }
  }
  return null
}

const OTHERS = /^((similar|related|other|more|recommended|latest|featured|recent|all|our) ((open|current|available) )?(jobs|roles|openings|positions|opportunities|careers|vacancies|(job|role|position|vacancy) (results|listings|postings|ads|matches|openings|opportunities))|(still|keep) looking|(jobs|roles) you (may|might)|you (may|might) also)/
const AFTER = /^((how to )?apply\b|submit (your|an)? ?(application|resume|cv)|share (this|job)|job alerts?|create (a )?job alert|follow us|contact us|sign up|subscribe)/
const READS_LIKE = [/responsib|duties|deliverables|what you ll do|you will|you ll/, /requirement|qualif|must have|looking for|what you (bring|need)/, /\bexperience\b|skills/, /benefits|salary|pay|compensation|per hour|insurance|\brate\b/]
const LEAST = 500, LONGEST = 20_000
const TAIL = /\n+\s*(?:- )?(?:(?:apply|share|print|save|view (?:all|other)|back to|opens in)\b.{0,40}|©.*)\s*$/i
const trimmed = (t: string): string => { const less = t.replace(TAIL, ''); return less === t ? t : trimmed(less) }
/** The job as a person sees it on a page with no hidden posting data: from the heading that names it, down to the form or the next list of jobs, which it never reads past. Null when it doesn't read like one job. */
export function asWritten(html: string, role: string): string | null {
  const body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|template|svg|nav|footer|button|select|iframe)\b[\s\S]*?<\/\1>/gi, ' '), wanted = fold(role)
  if (!wanted) return null
  const same = (said: string): boolean => { const t = fold(plain(said)); return t !== '' && (` ${t} `.includes(` ${wanted} `) || (t.includes(' ') && ` ${wanted} `.includes(` ${t} `))) }
  const heads = [...body.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map(m => ({ from: m.index, to: m.index + m[0].length, says: m[2]! }))
  const called = (kind: RegExp): number[] => heads.filter(h => kind.test(fold(plain(h.says)))).map(h => h.from), others = called(OTHERS)
  const stops = [...others, ...called(AFTER), ...[...body.matchAll(/<(form|aside)\b/gi)].map(m => m.index)].sort((a, b) => a - b)
  const starts = heads.filter(h => same(h.says)).map(h => h.to)
  if (starts.length === 0 && same(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '')) starts.push(Math.max(0, body.search(/<main\b|<body\b/i)))
  return starts.map((from) => {
    const all = [...stops.filter(s => s > from), body.length].map(to => ({ to, t: plain(body.slice(from, to)).replace(/\n\s*\n(\s*\n)+/g, '\n\n') })), wall = all.findIndex(x => others.includes(x.to) && x.t.length >= LEAST)
    return all.slice(0, wall === -1 ? undefined : wall + 1).map(x => x.t).find(t => t.length >= LEAST && READS_LIKE.filter(r => r.test(fold(t))).length >= 3) ?? ''
  }).sort((a, b) => b.length - a.length).map(t => trimmed(t.slice(0, LONGEST))).find(Boolean) ?? null
}

export async function pageAt(get: Fetch, url: string, now: Date, role?: string): Promise<Listing | null> {
  const host = siteHost(url)
  if (!host || !(await robotsOf(get, host)).may(url)) return null
  const { text } = await words(get, url), l = fromPage(text, url, now)
  if (l || role === undefined || [...marked(text)].length) return l
  const seen = asWritten(text, role)
  return seen ? { key: postingKey(url), company: '', role, url, place: '', remote: null, posted: null, pay: readPay(seen), text: seen, shown: true } : null
}

const EMBEDS = /greenhouse\.io\/(?:embed\/job_(?:board|app)(?:\/js)?\?(?:[^"'\s]*?&(?:amp;)?)?for=|v1\/boards\/|(?=[a-z0-9_-]+\/jobs\/))([a-z0-9_-]+)/gi
export async function boardsNamedOn(get: Fetch, url: string): Promise<string[]> {
  const host = siteHost(url)
  if (!host || !(await robotsOf(get, host)).may(url)) return []
  return [...new Set([...(await words(get, url)).text.replace(/\\\//g, '/').replace(/%3D/gi, '=').matchAll(EMBEDS)].map(m => m[1]!.toLowerCase()))].filter(b => b !== 'embed').slice(0, 3)
}

const CAREERS = /\b(careers?|jobs?|employment|join (us|our team)|work (with|for|at) (us|\w+)|we('|’)?re hiring)\b/i, CAREERS_PATH = /\/(careers?|jobs?|employment|join-us|work-(with|for|at)-us)\b/i, CAREERS_HOST = /^(careers?|jobs?|hr)\d?\./i
const OPENINGS = /\b(open(ings| positions| roles)|current (openings|jobs|opportunities)|(view|see|search|browse|find|all) .{0,20}(jobs|openings|positions|opportunities)|job (search|openings|listings|board)|apply)\b/i
const NOT_FOR_THEM = /internal|alumni|student|subscribe|log-?in|sign-?(in|up)|exploration|volunteer|retiree/i, PLAINLY = /^(our )?(careers?|jobs?|employment|join (us|our team)|work (with|for|at) us|job openings|current openings|careers? (at|with) .{2,40})$/i
const LEGAL = /\b(privacy|terms|cookies?|legal|sms)\b/i
const VENDOR = /(^|\.)(ultipro|ukg|icims|paylocity|paycomonline|adp|governmentjobs|schooljobs|peopleadmin|myworkdayjobs|applicantpro|isolvedhire|bamboohr|taleo|oraclecloud|successfactors|jobvite|smartrecruiters|eightfold|dayforcehcm|appone|hrmdirect|applitrack|avature|paycor|recruitingbypaycor|csod|silkroad|hirebridge|clearcompany|jazzhr|applytojob|breezy|recruitee|teamtailor|rippling)\.(com|net|eu|ai|hr|io)$/i
type Anchor = { url: string, says: string }
const anchors = (html: string, at: string): Anchor[] => [...html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>|<iframe\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)]
  .map(m => ({ url: plain(m[1] ?? m[3]!), says: plain((m[2] ?? '').replace(/<[^>]+>/g, ' ')) })).filter(a => URL.canParse(a.url, at)).map(a => ({ ...a, url: new URL(a.url, at).href.replace(/^http:/, 'https:') })).filter(a => a.url.startsWith('https:') && !NOT_FOR_THEM.test(`${new URL(a.url).pathname} ${a.says}`))
export type Door = { board: { ats: Ats, board: string } | null, hosts: string[], page: string | null, stranger: string | null }
export const namesThem = (page: string, company: string): boolean => new RegExp(`(^| )${[...fold(company).replace(/ /g, '')].join(' ?')}( |$)`).test(fold(plain(page)))
const strangerAt = (page: { at: string, text: string }, link: string, company: string): string | null => { const now = new URL(page.at).hostname; return family(now) !== family(new URL(link).hostname) && !VENDOR.test(now) && !namesThem(page.text, company) ? now : null }
export async function movedTo(get: Fetch, link: string, company: string): Promise<string | null> {
  try { const host = siteHost(link); if (!host || !(await robotsOf(get, host)).may(link)) return null; const page = await words(get, link); return page.text ? strangerAt(page, link, company) : null }
  catch { return null }
}
export async function frontDoor(get: Fetch, link: string, company: string): Promise<Door> {
  const open = async (url: string) => { const host = siteHost(url); if (!host || !(await robotsOf(get, host)).may(url)) return null; const r = await words(get, url); return r.text ? r : null }
  const door: Door = { board: null, hosts: [], page: null, stranger: null }, hostOf = (u: string) => new URL(u).hostname
  const jobsAt = (list: Anchor[], home: string) => list.filter(a => hostOf(a.url) !== home && !LEGAL.test(`${a.says} ${new URL(a.url).pathname}`) && (VENDOR.test(hostOf(a.url)) || CAREERS_HOST.test(hostOf(a.url))))
  const look = (list: Anchor[], home: string): boolean => {
    for (const a of list) { const b = boardOf(a.url); if (b) { door.board = b; door.page = a.url; return true } }
    const jobs = jobsAt(list, home), best = jobs.find(a => OPENINGS.test(a.says)) ?? jobs[0]
    if (best) { door.page = best.url; door.hosts = [...new Set([hostOf(best.url), ...jobs.map(a => hostOf(a.url))])].slice(0, 3) }
    return best !== undefined
  }
  try {
    const first = await open(link)
    if (!first) return door
    const home = hostOf(first.at), list = anchors(first.text, first.at), stranger = strangerAt(first, link, company)
    if (stranger) return { ...door, stranger }
    if (CAREERS_PATH.test(new URL(first.at).pathname) && look(list, home)) return door
    const ways = list.filter(a => CAREERS.test(a.says) || CAREERS_PATH.test(new URL(a.url).pathname) || CAREERS_HOST.test(hostOf(a.url))), way = ways.find(a => PLAINLY.test(a.says)) ?? ways.find(a => CAREERS.test(a.says) && a.says.length < 40) ?? ways[0]
    if (look(ways, home) || !way) return door
    door.page = way.url
    const inside = await open(way.url)
    if (inside) look(anchors(inside.text, inside.at), hostOf(inside.at))
  }
  catch { return door }
  return door
}

const KNOCK = 8000
const ADDRESSES = [(n: string) => [`careers.${n}.com`, `jobs.${n}.com`], (n: string) => [`www.${n}careers.com`, `www.${n}jobs.com`, `careers.${n}.org`, `jobs.${n}.org`, `www.${n}jobs.org`]]
export async function siteByName(hunt: Hunt, get: Fetch, ...names: string[]): Promise<{ host: string, jobs: number } | null> {
  const usable = [...new Set(names)].filter(n => /^[a-z0-9-]{2,40}$/.test(n))
  for (const at of ADDRESSES) {
    const hosts = usable.flatMap(at)
    const there = await Promise.all(hosts.map(h => get(`https://${h}/robots.txt`, { signal: AbortSignal.timeout(KNOCK), headers: { 'user-agent': AGENT } }).then(r => r.ok || r.status === 404, (e: Error) => e.name === 'TimeoutError')))
    for (const host of hosts.filter((_, i) => there[i])) { const jobs = await trySite(hunt, get, host); if (jobs) return { host, jobs } }
  }
  return null
}

const KEEP = 'insert into site_posts (url, host, listing) values (?,?,?) on conflict (url) do update set listing = excluded.listing'
export async function trySite(hunt: Hunt, get: Fetch, host: string): Promise<number | null> {
  try {
    const { links, may } = await siteLinks(get, host)
    for (const url of [links[links.length >> 1], links[0], links.at(-1)]) {
      const l = url && await may(url) ? fromPage((await words(get, url)).text, url, hunt.now()) : null
      if (l) { hunt.db.prepare(KEEP).run(l.url, host, JSON.stringify(l)); return links.length }
    }
  }
  catch { return null }
  return null
}

export type SiteScan = { list: Listing[], open: number, keys: string[], other_title: string[], placed: boolean, other_place: number, later: number }
export async function readSite(hunt: Hunt, get: Fetch, host: string, wants: { title: (words: string) => boolean, place: (words: string) => boolean, near: string[] }): Promise<SiteScan> {
  const { links, may } = await siteLinks(get, host), start = Date.now(), db = hunt.db
  const all = new Set(links), put = db.prepare(KEEP), drop = db.prepare('delete from site_posts where url = ?')
  const had = new Map((db.prepare('select url, listing from site_posts where host = ?').all(host) as { url: string, listing: string }[]).map(r => [r.url, JSON.parse(r.listing) as Listing | null]))
  for (const url of had.keys()) if (!all.has(url)) { drop.run(url); had.delete(url) }
  const every = links.map(url => ({ url, words: linkWords(url) })), right = every.filter(l => wants.title(l.words))
  const placed = [...had.values()].filter(l => l !== null && l.place !== ''), named = placed.filter(l => ` ${fold(linkWords(l!.url))} `.includes(` ${fold(l!.place.split(/,| \/ /)[0]!)} `)).length
  const near = wants.near.length > 0 ? right.filter(l => wants.place(l.words)) : right, says = named * 2 > placed.length, here = says ? near : [...new Set([...near, ...right])]
  const list: Listing[] = []
  let read = 0, later = 0
  for (const { url } of here) {
    let l = had.get(url)
    if (l === undefined) {
      if (read >= MOST.pages || Date.now() - start > PATIENCE) { later++; continue }
      if (!await may(url)) continue
      read++
      const { status, text } = await words(get, url)
      if (status === 429 || status === 403) { later++; read = MOST.pages; continue }
      l = fromPage(text, url, hunt.now())
      put.run(url, host, JSON.stringify(l))
    }
    if (l) list.push(l)
  }
  return { list, open: links.length, keys: links.map(postingKey), other_title: every.filter(l => !wants.title(l.words) && (!says || wants.near.length === 0 || wants.place(l.words))).map(l => l.words), placed: says, other_place: right.length - here.length, later }
}
