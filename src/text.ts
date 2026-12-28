const SUFFIX = /\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|pbc|labs?|technologies|technology|software|hq|the)\b/g

export const fold = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const bareSite = (s: string): string => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/^.*@/, '').replace(/^(www|careers|jobs|mail|email)\./, '')
const IN_BRACKETS = /\(\s*((?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/?)\s*\)\s*$/i
/** "Harbor (harbor.gov)": the website tells two companies with one name apart. */
export const siteInName = (name: string): string | null => { const m = IN_BRACKETS.exec(name); return m ? bareSite(m[1]!) : null }
/** A form company's or a mail company's address says nothing about who the employer is. */
export const notTheirs = (site: string): boolean => /(^|\.)(greenhouse(-mail)?\.io|ashbyhq\.com|ashbymail\.com|lever\.co|workable(mail)?\.com|myworkday(jobs)?\.com|rippling\.com|gem\.com|smartrecruiters\.com|bamboohr\.com|icims\.com|jobvite\.com|breezy\.hr|linkedin\.com|indeed\.com|wellfound\.com|ycombinator\.com|gmail\.com|outlook\.com|yahoo\.com|icloud\.com)$/.test(bareSite(site))
export const sameSite = (a: string, b: string): boolean => { const x = bareSite(a), y = bareSite(b); return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`) }
export const companyKey = (name: string): string => {
  const base = fold(name.replace(/\(.*?\)/g, ' ')), site = siteInName(name)
  const short = base.replace(SUFFIX, ' ').replace(/\s+/g, '')
  return `${short === '' ? base.replace(/\s+/g, '') : short}${site ? `@${site}` : ''}`
}

const WHY = /\b(why|interest(s|ed)?|excit\w+|motivat\w+|resonat\w+|mission|draws?|drew|attract\w*|appeal\w*|stands? out)\b/i
export const named = (s: string, company: string): boolean => ` ${fold(s.replace(/['’]s\b/g, ''))} `.includes(` ${fold(company)} `)
const APPLIED = /\b(applied|apply|submitted an application)\b.{0,60}\b(with|to|at|for|here|before|previously|in the past)\b|\b(previously|ever|already|recently) (applied|submitted an application)\b/
/** "Have you applied here before?", "Have you interviewed with us?": true at one company and false at the next. */
export function beenHere(question: string): 'applied' | 'interviewed' | null {
  const q = fold(question)
  return !/^(have|did) you\b/.test(q) ? null : APPLIED.test(q) ? 'applied' : /\binterviewed (with|at|for|here|before)\b/.test(q) ? 'interviewed' : null
}
export const aboutThem = (question: string, company: string | null = null): boolean => beenHere(question) !== null || (WHY.test(question) && (/\b(us|our|we|here|this (role|company|team|position|job|opportunity|organi[sz]ation|school|hospital|practice))\b/.test(question) || (company !== null && named(question, company))))
const NOT_A_NAME = new Set('Jan Feb Mar Apr May Jun Jul Aug Sep Sept Oct Nov Dec January February March April June July August September October November December Present Current Currently Now Today The And For With Senior Junior Lead Staff Principal Head Chief Officer Director Manager Management Supervisor Assistant Associate Coordinator Specialist Engineer Engineering Developer Development Designer Design Architect Analyst Consultant Founder Cofounder Founding Owner President Partner Software Product Project Program Office Full Stack Front Back End Time Part Remote Hybrid Nurse Registered Driver Operator Technician Operations Sales Customer Service Support Marketing Company Inc LLC Corp Team Member Freelance Contract'.split(' '))
export function jobNow(resume: string): { said: string, names: string[] } | null {
  const lines = resume.split('\n').map(l => l.trim()).filter(Boolean), at = lines.findIndex(l => l.length < 140 && /\b(19|20)\d\d\s*([-–—]|to|until|till)\s*(the )?(present|current|now|today)\b/i.test(l))
  if (at < 0) return null
  const near = [lines[at]!]
  for (let i = at - 1; i >= Math.max(0, at - 2); i--) { const l = lines[i]!; if (l.length > 90 || /^[-*•]/.test(l) || /[.:;]$/.test(l) || /^(work |professional |relevant )?(experience|employment|history|work history)\b/i.test(l)) break; near.unshift(l) }
  const after = lines[at + 1]
  if (after && after.length < 90 && !/^[-*•]/.test(after) && !/[.;]$/.test(after)) near.push(after)
  const names = [...new Set(near.join(' ').match(/\b[A-Z][A-Za-z0-9&'’]{2,}/g) ?? [])].filter(w => !NOT_A_NAME.has(w) && !NOT_A_NAME.has(w[0]! + w.slice(1).toLowerCase()))
  return names.length ? { said: near.join(', '), names } : null
}
export const isRecorded = (what: string): boolean => /\binterview\b|\bon camera\b|\b(video|voice) (answers?|screen\w*|questions?|call)\b/i.test(what)
export const aboutOffice = (question: string): boolean => /\b(on[- ]?site|in[- ]person|hybrids?(?! (approach|solution|cloud|app|mobile|search|retrieval|architecture|infrastructure|system|algorithm|method|combination|of)s?\b)|commut(e|ing)|relocat\w*|days? (a|per) week|(?<!microsoft |ms |post |back |front )offices?(?! (manager|suite|assistant|365|administrator|software|skills)))\b/i.test(question)
const OPEN = /^\W*(please )?(what|why|how|describe|tell|explain|share|walk)\b/i, YES_OR_NO = /^\W*(do|does|did|are|is|was|were|have|has|can|could|will|would|may|should)\b/i
const YEARS = /\b(how many|number of|total) years\b|\byears of\b.{0,60}\bexperience\b/i, YEARS_SAID = new Set('how many number of total years year experience do you have the a an in with your what is are as been working work worked professional hands on relevant using and or for'.split(' '))
export const otherQuestion = (asked: string, saved: string, boxes: boolean): boolean => {
  if (/\bmiddle (name|initial)\b/i.test(asked) !== /\bmiddle (name|initial)\b/i.test(saved)) return true
  if (/\brelocat/i.test(asked) !== /\brelocat/i.test(saved) && [asked, saved].some(q => /\bsponsor|\bvisas?\b/i.test(q))) return true
  if (!boxes && OPEN.test(asked) && YES_OR_NO.test(saved)) return true
  if (!YEARS.test(asked) || !YEARS.test(saved)) return false
  const said = new Set(fold(asked).split(' '))
  return fold(saved).split(' ').some(w => !YEARS_SAID.has(w) && !said.has(w))
}
export const atLength = (question: string): boolean => WHY.test(question) || question.length > 140 || /\b(describe|tell us|tell me|share an? example|walk us|in your own words|cover letter)\b/i.test(question)

export const ONE_TAP = { question: 170, typed: 110, why: 130, choices: 4, choice: 18, all: 40 }
export const shortChoices = (c: string[]): boolean => c.length > 0 && c.length <= ONE_TAP.choices && c.every(x => x.length <= ONE_TAP.choice) && c.join('').length <= ONE_TAP.all
export const oneTap = (question: string, why: string, choices: string[] | null): boolean => why.length <= ONE_TAP.why && (choices === null ? question.length <= ONE_TAP.typed && !atLength(question) : question.length <= ONE_TAP.question && shortChoices(choices))

const STOP = new Set(['a', 'an', 'the', 'of', 'for', 'to', 'in', 'on', 'at', 'and', 'or', 'is', 'are', 'you', 'your', 'do', 'does', 'this', 'that', 'we', 'us', 'our', 'with', 'be', 'will', 'have', 'please', 'if', 'as', 'it', 'by', 'what', 'which', 'any', 'i', 'my', 'from', 'url', 'link', 'profile', 'enter', 'provide'])

const SAME: [RegExp, string][] = [[/\baccounting\b/g, 'accountancy'], [/\b(front|back) end\b/g, '$1end'], [/\bfull stack\b/g, 'fullstack'], [/\bsr\b/g, 'senior'], [/\bjr\b/g, 'junior'], [/\bmgr\b/g, 'manager'], [/\beng\b/g, 'engineer']]

export const words = (s: string): string[] => SAME.reduce((t, [re, to]) => t.replace(re, to), fold(s)).split(' ').filter(w => w !== '' && !STOP.has(w)).map(w => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w))

const titleWords = (t: string): string[] => words(t.replace(/\bdeveloper\b(?=\s*($|[^\w\s]|(i{1,3}|iv|[1-5])\b))/gi, 'engineer').replace(/\bmembers? of (the )?technical staff\b/gi, 'software engineer'))
const LEVEL = /^lead\b|\b(senior|sr|junior|jr|staff|principal|associate|i{1,3}|iv|v|[1-9])\b/g
export const plainTitle = (t: string): string => fold(t.split(/\s[-–—|]\s|[,(|:/]/)[0]!.replace(/\b(Sr|Jr)\./gi, '$1')).replace(LEVEL, ' ').replace(/\s+/g, ' ').trim()

export function nearTitles<T extends { title: string, jobs: number }>(seen: T[], wanted: string[]): T[] {
  const many = new Map<string, number>(), want = wanted.map(t => new Set(titleWords(plainTitle(t) || t)))
  for (const s of seen) for (const w of new Set(titleWords(s.title))) many.set(w, (many.get(w) ?? 0) + 1)
  const weight = (w: string) => 1 / Math.log2(2 + (many.get(w) ?? 0))
  const close = (t: string) => { const have = new Set(titleWords(t)), sum = (ws: Iterable<string>) => [...ws].reduce((n, w) => n + weight(w), 0); return Math.max(0, ...want.map(w => sum([...w].filter(x => have.has(x))) / sum(new Set([...w, ...have])))) }
  return seen.map(s => ({ s, at: close(s.title) })).filter(x => x.at > 0).sort((a, b) => b.at - a.at || b.s.jobs - a.s.jobs).map(x => x.s)
}

const BESIDE = new Set(['senior', 'junior', 'staff', 'principal', 'lead', 'associate', 'founding', 'i', 'ii', 'iii', 'iv', 'v', '1', '2', '3', '4', '5'].flatMap(words))
export function together(role: string, title: string): boolean {
  const core = (t: string) => titleWords(t.replace(/\bsoftware development engineer\b/gi, 'software engineer')).filter(w => !BESIDE.has(w)), want = core(title)
  const said = /(?<!\bfound)ing\b/i.test(title) ? role : role.replace(/\b(?!founding)\w{3,}ing\b/gi, 'doing')
  const either = /([^\s(]+)\s*(?:\/|&|\band\b)\s*([^\s)]+)/gi
  return want.length === 0 || [said, said.replace(either, '$1'), said.replace(either, '$2')].some((r) => {
    const parts = r.split(/\s[-–—|]\s|[,(|:]/).map(core), job = parts[0]!.filter(w => w !== 'software' || want.includes(w))
    return parts.some(p => p.some((_, i) => i + want.length <= p.length && want.every(w => p.slice(i, i + want.length).includes(w))))
      || (job.at(-1) === want.at(-1) && job.every(w => want.includes(w)) && want.every(w => parts.flat().includes(w)))
  })
}

export function titleAt(role: string, titles: string[], near = true): number {
  const have = new Set(titleWords(role)), size = (t: string) => { const w = titleWords(t); return w.length > 0 && w.every(x => have.has(x)) && (near || together(role, t)) ? w.length : 0 }
  const closest = Math.max(0, ...titles.map(size))
  return closest === 0 ? -1 : titles.findIndex(t => size(t) === closest)
}

export function broader(role: string, titles: string[]): boolean {
  const has = titleWords(plainTitle(role))
  return has.length >= 2 && titles.some((t) => { const w = titleWords(plainTitle(t)); return w.length >= 2 && ((w.at(-1) === has.at(-1) && has.every(x => w.includes(x))) || w.every(x => has.includes(x))) })
}

const POLITE = new Set(['valid', 'current', 'active', 'good', 'clean', 'strong', 'solid', 'proven', 'must', 'required', 'requir', 'age', 'year', 'yr'])
export function covers(whole: string, part: string): boolean {
  const of = (s: string) => new Set(words(s).filter(w => !POLITE.has(w))), a = of(whole), b = of(part)
  return fold(whole) === fold(part) || (b.size > 0 && [...b].every(w => a.has(w)))
}

export function partOf(whole: string, part: string): boolean {
  const a = new Set(words(whole)), b = [...new Set(words(part))].filter(w => !POLITE.has(w))
  return b.length > 0 && b.filter(w => a.has(w)).length / b.length >= 0.6
}

export function likeness(a: string, b: string): number {
  const x = new Set(words(a)), y = new Set(words(b))
  if (x.size === 0 || y.size === 0) return 0
  let both = 0
  for (const w of x) if (y.has(w)) both++
  return (2 * both) / (x.size + y.size)
}

const ASKING = new Set(['can', 'could', 'should', 'would', 'when', 'where', 'how', 'who', 'why', 'they', 'them', 'their', 'there', 'one', 'use', 'put', 'pick', 'say', 'form', 'ask', 'agent', 'job', 'compani', 'some', 'all', 'about', 'want', 'need', 'not', 'no', 'yes', 'so', 'than', 'then', 'into', 'out', 'up', 'get', 'go', 'like', 'just', 'also', 'too', 'only', 'more', 'most', 'other', 'these', 'those', 'whose', 'here', 'now', 'it', 'its', 'asks', 'asked', 'ai', 'help', 'may', 'own', 'two', 'three', 'ever', 'been', 'has', 'had', 'sentenc', 'word', 'line', 'built', 'start', 'writ', 'answer', 'question', 'each', 'every', 'many', 'much', 'won', 'don', 's', 't', 'll', 're', 've'])
export const meant = (s: string): Set<string> => new Set(words(s).map(w => w.replace(/e$/, '')).filter(w => !ASKING.has(w) && !ASKING.has(w + 'e')))

export function sameAsk(a: string, b: string): boolean {
  const x = meant(a), y = meant(b), both = [...x].filter(w => y.has(w)).length
  return both >= 3 && both / Math.min(x.size, y.size) >= 0.3
}

export type Ats = 'ashby' | 'greenhouse' | 'lever' | 'workable'
export type Posting = { ats: Ats, board: string, id: string }

const READERS: [RegExp, (m: RegExpExecArray) => Posting][] = [
  [/jobs\.(?:eu\.)?ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i, m => ({ ats: 'ashby', board: decodeURIComponent(m[1]!), id: m[2]!.toLowerCase() })],
  [/(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_app\?(?:.*&)?for=)?([a-z0-9_-]+)\/jobs\/(\d+)/i, m => ({ ats: 'greenhouse', board: m[1]!.toLowerCase(), id: m[2]! })],
  [/greenhouse\.io\/embed\/job_app\?.*?for=([a-z0-9_-]+).*?token=(\d+)/i, m => ({ ats: 'greenhouse', board: m[1]!.toLowerCase(), id: m[2]! })],
  [/jobs\.(?:eu\.)?lever\.co\/([^/?#]+)\/([0-9a-f-]{36})/i, m => ({ ats: 'lever', board: m[1]!, id: m[2]!.toLowerCase() })],
  [/apply\.workable\.com\/([^/?#]+)\/j\/([0-9a-z]+)/i, m => ({ ats: 'workable', board: m[1]!.toLowerCase(), id: m[2]!.toUpperCase() })],
]

export function postingOf(url: string): Posting | null {
  for (const [re, read] of READERS) {
    const m = re.exec(url)
    if (m) return read(m)
  }
  return null
}

const WORKDAY = /^https?:\/\/([a-z0-9-]+)\.wd\d+\.myworkday(?:jobs|site)\.com\//i
/** The employer's own place on a hiring system. A Workday can carry sister companies, so there the names have to agree too. */
export const employerAt = (url: string): { at: string, sisters: boolean, board: string } | null => {
  const p = postingOf(url), w = p ? null : WORKDAY.exec(url)
  return p ? { at: `${p.ats}/${p.board.toLowerCase()}`, sisters: false, board: p.board } : w ? { at: `workday/${w[1]!.toLowerCase()}`, sisters: true, board: w[1]! } : null
}

export const SEARCHED = 'workable-view:'
/** Workable's own job board names a job its own way, and never says which employer's board it is on. */
export const viewedAt = (url: string): string | null => /^https?:\/\/jobs\.workable\.com\/view\/([A-Za-z0-9]+)/i.exec(url)?.[1] ?? null
const numbersIn = (url: string): string[] => url.match(/(?<![a-z0-9])\d{6,}(?![a-z0-9])/gi) ?? []
export const sameNumber = (a: string, b: string): boolean => numbersIn(a).some(n => numbersIn(b).includes(n))
export function postingKey(url: string): string {
  const p = postingOf(url)
  if (p) return `${p.ats}:${p.id}`
  const seen = viewedAt(url)
  if (seen) return `${SEARCHED}${seen}`
  const u = new URL(url)
  const gh = u.searchParams.get('gh_jid')
  if (gh) return `greenhouse:${gh}`
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|source$|src$|gh_src$|lever-|trk)/i.test(k)) u.searchParams.delete(k)
  u.searchParams.sort()
  return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/(apply|application)?\/?$/, '')}${u.search}`.toLowerCase()
}

export const boardOf = (text: string): { ats: Ats, board: string } | null => {
  const t = text.trim()
  const short = /^(ashby|greenhouse|lever|workable)[/:]([\w.%-]+)$/i.exec(t)
  if (short) return { ats: short[1]!.toLowerCase() as Ats, board: short[2]! }
  const m = /(?:^|\/\/|\.)(?:jobs\.(?:eu\.)?(ashbyhq)\.com|(?:job-)?boards(?:\.eu)?\.(greenhouse)\.io|jobs\.(?:eu\.)?(lever)\.co|apply\.(workable)\.com)\/([^/?#]+)/i.exec(t)
  if (!m) return null
  const ats: Ats = m[1] ? 'ashby' : m[2] ? 'greenhouse' : m[3] ? 'lever' : 'workable'
  return { ats, board: decodeURIComponent(m[5]!) }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', bull: '•', hellip: '…', middot: '·', copy: '©', reg: '®', trade: '™', raquo: '»', laquo: '«', rarr: '→', larr: '←', pound: '£', euro: '€', deg: '°', times: '×', eacute: 'é', shy: '' }
const unescape = (s: string): string => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, e: string) => {
  if (e[0] === '#') return String.fromCodePoint(e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
  return ENTITIES[e.toLowerCase()] ?? whole
})

export const plain = (html: string): string => {
  const source = /&lt;[a-z/]/i.test(html) ? unescape(html) : html
  return unescape(source
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<(br|\/p|\/div|\/h\d|\/ul|\/ol)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/^([-•●])\n+(?=[^\s\-•●])/gm, '$1 ').replace(/\n{3,}/g, '\n\n').trim()
}

const PAY = /(?:US|CA|A)?([$£€])\s?(\d{1,3}(?:[,.]\d{3})+(?:\.\d{2}(?!\d))?|\d+(?:\.\d+)?)\s?([kK])?(?:\s?(?:USD|CAD|GBP|EUR))?(?:\s?(?:-|–|—|to)\s?(?:(?:US|CA|A)?[$£€])?\s?(\d{1,3}(?:[,.]\d{3})+(?:\.\d{2}(?!\d))?|\d+(?:\.\d+)?)\s?([kK])?)?/

const SIGN: Record<string, string> = { '$': 'USD', '£': 'GBP', '€': 'EUR' }

export const OLD_AFTER = 60
export function ageOf(posted: string, now: Date | string): { days: number, words: string, old: boolean } {
  const days = Math.max(0, Math.floor((new Date(now).getTime() - new Date(posted).getTime()) / 86_400_000)), n = (x: number, one: string) => `${x} ${one}${x === 1 ? '' : 's'}`
  return { days, words: days < 1 ? 'a day' : days < 14 ? n(days, 'day') : days < OLD_AFTER ? n(Math.round(days / 7), 'week') : days < 730 ? n(Math.round(days / 30.4), 'month') : n(Math.floor(days / 365), 'year'), old: days >= OLD_AFTER }
}

export type Pay = { min: number, max: number, currency: string, per: 'year' | 'hour' }

const AREA = /\b(?:tier|zone|region|area|geo)\s?(?:\d|[A-E])\b/gi
const NOT_SALARY = /^\s?(?:in |of )?(?:(?:annual|yearly|one-time|new[- ]hire|initial) )?(?:(?:equity|stock|RSU|option) (?:grants?|awards?|refresh(?:ers?)?)|RSUs\b|(?:sign(?:ing)?[- ]?on|signing|retention|referral|relocation) (?:bonus|award|package|stipend))/i
export function readPay(words: string): Pay | null {
  const at = [...words.matchAll(AREA)].map(m => m.index), areas = at.length > 1 ? at.map((i, n) => onePay(words.slice(i, Math.min(i + 260, at[n + 1] ?? Infinity)))) : []
  const [a, ...rest] = areas.filter(p => p !== null)
  if (a && rest.length && rest.every(p => p.per === a.per && p.currency === a.currency) && areas.every(p => p !== null)) return { ...a, min: Math.min(a.min, ...rest.map(p => p.min)), max: Math.max(a.max, ...rest.map(p => p.max)) }
  return onePay(words)
}
function onePay(words: string): Pay | null {
  const text = words.replace(/\b(USD|GBP|EUR)\s?(?=\d)/g, (_, c: string) => Object.keys(SIGN).find(k => SIGN[k] === c)!)
  for (const m of text.matchAll(new RegExp(PAY, 'g'))) {
    if (NOT_SALARY.test(text.slice(m.index + m[0].length))) continue
    const num = (raw: string, k: string | undefined) => Number(raw.replace(/[,.](?=\d{3}\b)/g, '')) * (k ? 1000 : 1)
    const top = m[4] === undefined ? undefined : num(m[4], m[5])
    const low = num(m[2]!, m[3] ?? (top !== undefined && num(m[2]!, undefined) < 1000 && m[5] ? 'k' : undefined))
    const high = top ?? low
    const near = text.slice(m.index, m.index + m[0].length + 24), before = text.slice(Math.max(0, m.index - 24), m.index)
    if (high >= 20_000 && high <= 2_000_000) return { min: Math.round(low), max: Math.round(high), currency: SIGN[m[1]!]!, per: 'year' }
    if (high >= 10 && high <= 600 && (/hour|\/\s?hr/i.test(near) || /hourly|per hour/i.test(before))) return { min: low, max: high, currency: SIGN[m[1]!]!, per: 'hour' }
  }
  return null
}

const AI = String.raw`(?:AI|A\.I\.|LLMs?|ChatGPT|Claude|Copilot|GPT|generative AI|artificial intelligence|(?:large )?language models?)`
const any = (...parts: string[]) => new RegExp(parts.join('|'), 'i')
const THEIR_AI = any(
  String.raw`\b(?:don.?t|do not|does not|doesn.?t|will not|won.?t|must not|may not|please avoid|avoid|refrain from|not to|never|no) (?:the )?(?:use|using|usage|help|assistance|aid|rely|relying|permit|allow|accept)\b[^.]{0,30}\b${AI}\b`,
  String.raw`\b(?:not|never|don.?t) (?:write|draft|compose|answer|generate|create|complete|fill)\b[^.;:]{0,40}\b(?:with|using|via|through)\b[^.;:]{0,20}\b${AI}\b`,
  String.raw`\bwithout (?:any |the )?(?:use of |using |help of |help from )?${AI}\b(?! it\b)`,
  String.raw`\b${AI}\b[^.]{0,60}(?:not (?:be )?(?:allowed|permitted|accepted)|prohibited|not previously|disqualif|will be rejected)`,
  String.raw`\b(?:undisclosed|unapproved|unauthori[sz]ed) use of ${AI}\b`,
  String.raw`\b${AI}[- ](?:generated|written|assisted)\b[^.]{0,30}\b(?:applications?|cover letters?|r[eé]sum[eé]s?|answers?|responses?|submissions?)\b[^.]{0,50}\b(?:not|reject\w*|disqualif\w*|discard\w*|discourag\w*|ignored|tell|spot)\b`,
  String.raw`\b${AI}\b.{0,30}\bas your own\b`,
  String.raw`\b(?:applications?|cover letters?|r[eé]sum[eé]s?|answers?|responses?|submissions?|essays?)\b[^.]{0,20}\b(?:written|generated|created|produced|drafted) (?:by|with|using) (?:an? )?${AI}\b[^.]{0,60}\b(?:not|reject\w*|disqualif\w*|discard\w*|ignored)\b`,
  String.raw`\b(?:did|have|do) you (?:use|used)\b[^?]{0,30}\b${AI}\b[^?]{0,40}\b(?:write|draft|prepare|complete|fill)\w*\b[^?]{0,30}\b(?:application|answers?|responses?|cover letter|r[eé]sum[eé]|essay)`,
  String.raw`\b(?:not|never|don.?t|do not)\b(?:\s+\w+){0,2}\s+(?:submit|send|use|include|provide)\b[^.]{0,20}\b${AI}[- ](?:generated|written|created|produced)\b`,
  String.raw`\b(?:policy|policies|guidance|guidelines?|guide|rules|principles)\b.{0,80}\b${AI}\b.{0,60}\b(?:(?<!AI |LLM )application|interview|candida|hiring)`,
  String.raw`\bcandidates?.{0,3} (?:use of )?${AI}\b.{0,20}\b(?:guide|guidelines|guidance|policy|usage|use)\b`,
  String.raw`\b(?:encouraged|welcome|free|allowed|permitted|fine|ok|okay) to use\b.{0,20}\b${AI}\b.{0,60}\b(?:assessment|application|interview|take-?home|challenge|exercise|test|project)`,
)
const OWN_WORDS = /\byour own (voice|words)\b|\b(hear|want) your (own )?(voice|words)\b|\bwrite (it|this|these|them|your (answers?|responses?)) (all )?yourself\b|\bwrite your own (\w+ ){0,2}(answers?|responses?|essays?|cover letters?)\b|\b(complet|fill|submit|apply)\w*\b.{0,40}\bon (someone|somebody|another person).{0,12}\bbehalf\b/i, TO_AGENTS = new RegExp(String.raw`\bif you(?: are|'re|’re) (?:an? )?(?:${AI}|bot|automated)`, 'i'), ADDRESSED = new RegExp(String.raw`^\W*(?:note to |attention,? |dear )?(?:${AI})[- ]?(?:agents?|assistants?|bots?)\b[^:]{0,30}:\s*(?:please\s+)?(?:include|mention|add|use|put|write|say|insert|start|end|type|begin)\b`, 'i')
const NOT_THEIRS = /\b(we|our \w+|employers?|recruiters?)\b.{0,12}\b(never|not|don.t) (use|rely)\b|\breviewed without\b|\bsearch (experience|in your)|\b(would|could) take without\b/i
const DUTY = /^[-•*·–]\s*(?!\s|do not|don.t|please|never|no |avoid|you may not|applications?|answers?)/i, LATER = /\b(interview\w*|assessments?|sessions?|rounds?|take-?home|live (coding|exercise)|exercises?|challenge)\b/i, FINE = /\b(encouraged|welcome|free|allowed|fine|ok|okay) to use\b/i, POINTER = /\b(policy|policies|guidance|guidelines?|guide|principles)\b/i

const CATCH: RegExp[] = [
  /\b(must|needs? to|needed to|required to|requires? (you|candidates?|applicants?) to|have to|has to)\b.{0,30}\b(be )?(based|located|living|live|reside|residing|resident)\b.{0,12}\b(in|within|near|around|of)\b|\b(must|needs? to|required to|have to)\b.{0,20}\brelocate\b/i,
  /\b(resid(e|es|ing|ents?)|located|live|living|based|hire|hiring|eligible|employ)\b.{0,90}\b(following|these|listed|certain|select|approved) (\w+ )?(states|locations|areas|cities)\b|\b(unable to|not able to|cannot|can't|do not|don't|not currently|not considering)\b.{0,40}\b(hire|hiring|employ|consider|candidates)\b.{0,60}\b(in|from)\b/i,
  /\b(\d|one|two|three|four|five)\+?(\s*[-–to]+\s*(\d|three|four|five))? days?\b.{0,30}\b(week|office|on-?site|in[- ]person)|\bwithin \d+ (miles|minutes)|\b(tuesday|wednesday|thursday)s?\b.{0,60}\boffice/i,
  /\b(expect\w*|requir\w+|must|mandatory)\b.{0,90}\b(in[- ]person|on-?site|in[- ]office|in the office|in one of our offices|from the [\w, ]+ office)\b|\b(in[- ]person|on-?site|in[- ]office)\b.{0,50}\b(required|mandatory|quarterly|expected)|\b(role|position|job)\b.{0,12}\b(is|will be)\b.{0,12}\b(hybrid|on-?site|in[- ]office|in[- ]person)\b|\bhybrid (role|position|schedule)\b/i,
  /\bsecurity clearance|\bts\/sci|\bsecret clearance|\bpublic trust|\bpolygraph|\bu\.?s\.? citizen(ship)?\b.{0,60}\b(required|must|only)|\bmust be an? u\.?s\.? (citizen|person)/i,
  /\b(within|based in|located in|reside in|live in|candidates in|overlap with|work(ing)?( \w+)? (in|on))\b.{0,60}\b(eastern|central|mountain|pacific|e[sd]?t|c[sd]?t|p[sd]?t|m[sd]t|gmt|utc|cet|us|u\.s\.|european|north american?|emea|apac)\b.{0,30}\b(time ?zones?|hours)\b/i,
  /\btravel\b.{0,60}\d+\s*%|\d+\s*%.{0,40}\btravel|\bwillingness to travel|\b(able|willing) to travel/i,
  /^(available |open |current )?(work )?(shifts?|schedule|hours)( available| hours| times?)?( \w+)?:|\b(day|night|swing|evening|morning|graveyard|overnight|weekend|rotating|first|second|third|1st|2nd|3rd)[- ]shifts?\b|\b\d{1,2}(:\d\d)? ?[ap]\.?m\.? ?([-–]|to|until) ?\d{1,2}(:\d\d)? ?[ap]\.?m\b/i,
  /\b(subject to|able to work|willing(ness)? to work|must work|available to work|availability|requires?)\b.{0,70}\b(overnights?|nights|evenings|weekends|holidays)\b/i,
  /\b\d+\s*(\+|or more|[-–]\s*\d+)\s*(or more )?years?\b/i,
]

const ASKS_HEAD = /^(?=.{3,90}$)(?!.*\b(we offer|benefits|perks)\b).*\b(requirements?|qualifications?|must[- ]haves?|what (we.re|we are|you.re|we) (looking for|look for|need|seek\w*)|(we.re|we are) (looking for|seeking)|who you are|about you|your (background|experience|expertise|profile|skills)|what you.?(ll| will)? (need|bring|have)|you (have|bring|should have|might be|may be|are)|you.?(ll| will) (need|bring|have)|(experience|skills)\b.{0,30}\b(seek\w*|need\w*|required|bring|have)|(required|minimum|basic|essential) \w+|(good|great|strong) fit|what it takes|you\b:?$|ideal candidates?|skills,? (and|&) )/i
const BONUS = /\b(nice[- ]to[- ]haves?|bonus|preferred|pluses|plus points|extra credit|even better)\b/i
const bulleted = (l: string) => /^[-•●*·–▪◦]\s*\S/.test(l)
export function asksFor(text: string): string[] {
  const lines = text.split(/\n+/).map(l => l.trim()).filter(l => l && l !== '-' && l !== '/')
  let best: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (bulleted(lines[i]!) || !ASKS_HEAD.test(lines[i]!) || BONUS.test(lines[i]!)) continue
    const got: string[] = []
    for (let k = i + 1; k < lines.length && got.length < 14; k++) {
      const l = lines[k]!
      if (bulleted(l)) { const said = l.replace(/^[-•●*·–▪◦\s/]+/, ''); if (said.length > 3) got.push(said) }
      else if (got.length || k > i + 4 || BONUS.test(l)) break
    }
    if (got.length > 1 && (best.length === 0 || /\d\+?\s*(or more )?years/i.test(got.join(' ')) && !/\d\+?\s*(or more )?years/i.test(best.join(' ')))) best = got
  }
  return best
}

export function catches(text: string): string[] {
  const parts = text.split(/\n+|(?<=[.!?])\s+(?=[A-Z*])/).map(s => s.replace(/^[-•*\s]+/, '').trim()).filter(Boolean), out: string[] = []
  for (const re of CATCH) {
    const i = parts.findIndex(p => re.test(p) && !out.includes(p) && !/\bwhether you|\bno minimum\b/i.test(p))
    if (i < 0) continue
    let line = parts[i]!
    for (let k = i + 1; k < parts.length && k < i + 5 && (parts[k - 1]!.endsWith(':') || (k > i + 1 && /^[\w ]{2,24}:/.test(parts[k]!))); k++) line += ` ${parts[k]}`
    out.push(line)
  }
  return out.map((s) => {
    const room = /:.*:/.test(s) || s.split(',').length > 9 ? 1400 : 320
    if (s.length <= room) return s
    const at = Math.max(0, Math.min(...CATCH.map(re => re.exec(s)?.index ?? Infinity)) - 60), from = at === 0 ? 0 : s.indexOf(' ', at) + 1
    return `${from ? '…' : ''}${s.slice(from, from + room).trimEnd()}${from + room < s.length ? '…' : ''}`
  })
}

export type Limit = { most: number, days: number | null, line: string }
const COUNTED = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve'.split('|'), N = `(\\d{1,3}|a|an|once|twice|${COUNTED.join('|')})`
const HOW_MANY = [new RegExp(`\\b${N} (?:active |total |job |separate |different )*(?:applications?|roles?|positions?|jobs?|openings?)\\b`), new RegExp(`\\bapply (?:only |up to |at most |no more than |more than )?${N}(?: times?)?\\b`)]
const HOW_LONG = new RegExp(`\\b(?:per|within|in|every|each|over|during|for)\\b(?: (?:the|any|a|an|last|past|given|rolling|period|of|same|calendar)\\b)*(?: ${N})? (day|week|month|year|quarter)s?\\b`)
const SPAN: Record<string, number> = { day: 1, week: 7, month: 30.5, quarter: 91, year: 365 }, worth = (w: string | undefined): number => (w === undefined || /^(an?|once)$/.test(w) ? 1 : w === 'twice' ? 2 : /^\d/.test(w) ? Number(w) : COUNTED.indexOf(w) + 1)
const SAME_JOB = /\b(?:same|this) (?:\w+ )?(?:role|job|position|posting|opening)\b/, AGAIN = '(?:re ?apply(?:ing)?|apply(?:ing)? again)'
const NOT_AGAIN = new RegExp(`\\b(?:not|never|cannot|can t|don t|won t) (?:be (?:able|eligible|allowed) to )?${AGAIN}\\b|\\bwait\\b.* (?:before|to) (?:you )?${AGAIN}\\b|\\b${AGAIN} after\\b`), A_WHILE = new RegExp(`\\b${N} (day|week|month|year|quarter)s?\\b`)
const AT_ONCE = new RegExp(`\\b${N} (?:active |open |live |current |pending |total |job |different )*(?:applications?|(?<=apply (?:for |to )?(?:only |up to |at most |no more than )?${N} (?:active |open |different )*)(?:roles?|positions?|jobs?))\\b(?:(?!\\bapplications?\\b).){0,40}\\bat (?:a|one|any|any one|any given|the same) time\\b`)
const APPLIED_LATELY = new RegExp(`\\b(?:you|who|candidates?|applicants?) (?:(?:have|has|ve|already|previously|recently) )*applied\\b(.*?)\\b(?:within|in) the (?:last|past) ${N} (day|week|month|year|quarter)s?\\b.*\\b(?:cannot|can t|unable to|not able to|not eligible)\\b.*\\b(?:apply|application)`)
export function limitsIn(text: string): Limit[] {
  const out: Limit[] = []
  const add = (line: string, most: number, n: string | undefined, span: string) => { const days = Math.round(worth(n) * SPAN[span]!); if (most > 0 && most <= 25 && days >= 7 && days <= 731) out.push({ most, days, line: line.replace(/^[-•*]\s*/, '').slice(0, 300) }) }
  const lines = text.split(/\n|(?<=[.!?])\s+/)
  for (const [i, raw] of lines.entries()) {
    if (!/appl(y|ic)/i.test(raw) || (i > 0 && ofOneJob(lines[i - 1]!) && sameJobAgain(raw))) continue
    const again = NOT_AGAIN.test(fold(raw)) && !SAME_JOB.test(fold(raw)) && A_WHILE.exec(fold(raw))
    if (again) { add(raw.trim(), 1, again[1], again[2]!); continue }
    const lately = APPLIED_LATELY.exec(fold(raw))
    if (lately && !SAME_JOB.test(lately[1]!)) { add(raw.trim(), 1, lately[2], lately[3]!); continue }
    const once = /\b(?:limit\w*|max\w*|up to|only|no more than|at most|can|may)\b/.test(fold(raw)) && !/\b(?:review|read|process|handle|manage|work)\w*\b/.test(fold(raw)) && AT_ONCE.exec(fold(raw)), most = once ? worth(once[1]) : 0
    if (once && most > 0 && most <= 25) { out.push({ most, days: null, line: raw.trim().replace(/^[-•*]\s*/, '').slice(0, 300) }); continue }
    if (!/\bappl(y|ic)/i.test(raw) || !/limit|max|up to|only|no more|at most|\bcan\b|\bmay\b/i.test(raw)) continue
    const line = raw.trim(), f = fold(line)
    if (!/\b(applicants?|applications?|apply|applying)\b/.test(f) || !/\b(limit\w*|max\w*|up to|only|no more than|at most|can|may)\b/.test(f)) continue
    const many = HOW_MANY.map(re => re.exec(f)).find(Boolean), rest = many ? f.slice(many.index + many[0].length) : '', long = HOW_LONG.exec(rest)
    if (!many || !long) continue
    add(line, worth(many[1]), long[1], long[2]!)
  }
  return out
}

const ofOneJob = (line: string): boolean => SAME_JOB.test(fold(line)) && /\blimit/.test(fold(line))
const ONCE_PER = new RegExp(`\\b(?:once|one application|1 application)\\b(?: (?!once\\b)\\w+){0,6}? (?:every|per|in|within|each)(?: (?:any|a|the|rolling))? ${N} (day|week|month|year|quarter)s?\\b`)
const sameJobAgain = (line: string): boolean => ONCE_PER.test(fold(line)) && !/\b(?:applications?|roles?|jobs?|positions?|openings?)\b/.test(fold(line))
export function jobLimitIn(text: string): { days: number, line: string } | null {
  const lines = text.split(/\n|(?<=[.!?])\s+/)
  for (const [i, raw] of lines.entries()) {
    if (!ofOneJob(raw)) continue
    const said = [raw, lines[i + 1] ?? ''].find(l => ONCE_PER.test(fold(l))), m = said ? ONCE_PER.exec(fold(said)) : null
    if (!m) continue
    const days = Math.round(worth(m[1]) * SPAN[m[2]!]!)
    if (days >= 7 && days <= 731) return { days, line: (said === raw ? raw : `${raw} ${said}`).trim().replace(/^["'“]|["'”]$/g, '').slice(0, 300) }
  }
  return null
}

const GAP = /\b(?:rather than|without|instead of)\s+(?:a|an|the)\s+[\w ]{0,24}?\btitle\b|\bnever\s+held\b|\b(?:is|are|was|were)\s+not\s+on\s+my\s+(?:resume|record|cv)\b|\b(?:isn't|aren't|wasn't)\s+on\s+my\s+(?:resume|record|cv)\b|\bwould\s+be\s+new\s+to\s+me\b|\bI\s+(?:have\s+not|haven't|have\s+never|haven't\s+ever|don't\s+have|lack)\b/i
const ASKS_ABOUT_IT = /\b(experience|have you|do you have|did you|are you familiar|worked with|used)\b/i

export function tells(words: string, question = ''): string[] {
  const gap = GAP.exec(words)
  if (!gap || YES_OR_NO.test(question.trim()) || ASKS_ABOUT_IT.test(question)) return []
  return [`"${gap[0]}" names something they lack, and nothing here asked. Say what they have and why it fits. If the form asked about this directly, keep the honest answer`]
}

export const calendlyIn = (text: string): string | null => /https?:\/\/(?:www\.)?calendly\.com\/[\w.-]+\/[\w-]+/i.exec(text)?.[0] ?? null

export type AiRule = { line: string, stops: boolean, agents: boolean }
export const aiRules = (text: string): AiRule[] => [...new Set(text.split(/\n|(?<=[.!?])\s+/).map(l => l.trim()))].flatMap((l) => {
  const own = OWN_WORDS.test(l), addressed = ADDRESSED.test(l), agents = TO_AGENTS.test(l) || addressed
  if (l === '' || NOT_THEIRS.test(l) || (DUTY.test(l) && !own) || !(own || agents || THEIR_AI.test(l))) return []
  return [{ line: l.slice(0, 300), stops: own || (agents && !addressed) || (!agents && !(LATER.test(l) || FINE.test(l) || POINTER.test(l))), agents }]
})
const MAIL_TO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/
const MAILS_IT = /\b(?:e-?mail|send|submit|forward)\b/i
const THE_APPLICATION = /\b(?:appl(?:y|ying|ications?)|resum[eé]s?|résumés?|cvs?|cover letters?|portfolios?|introductions?|notes?)\b/i
const MAIL_FIRST = /^\W*(?:important:?\s*)?(?:please\s+)?e-?mail\b/i
const NOT_TO_APPLY = /accommodat|disabilit|accessib|assistance|adjustment|fraud|scam|phish|suspicious|impersonat|agenc|recruiters?\b|third.part|unsolicited|privacy|personal (?:data|information)|opt.?out|\bquestions?\b|\bdo not (?:e-?mail|send)|\bdon['’]t (?:e-?mail|send)|\bstatus\b/i
const SKIPS_FORM = /\b(?:do not|don['’]t|instead of|rather than|no need|skip|ignore)\b[^.!?]{0,60}\b(?:form|apply (?:here|through|via))\b/i
export function mailInstead(text: string): string[] {
  const lines = text.split(/\n|(?<=[.!?])\s+/).map(l => l.trim())
  return [...new Set(lines.flatMap((l, i) => {
    if (!MAIL_TO.test(l) || NOT_TO_APPLY.test(l) || !(MAIL_FIRST.test(l) || (MAILS_IT.test(l) && THE_APPLICATION.test(l)))) return []
    const next = lines[i + 1] ?? ''
    return [`${l}${SKIPS_FORM.test(next) ? ` ${next}` : ''}`.slice(0, 400)]
  }))]
}
const noteLines = (s: string | null): string[] => (s ?? '').split('\n').map(l => l.trim().replace(/^[-*•]\s+/, '')).filter(l => fold(l) !== '')
const holds = (text: string, line: string): boolean => ` ${fold(text)} `.includes(` ${fold(line)} `)
export const ownLines = (own: string | null): string[] => (own ? JSON.parse(own) as string[] : [])
export function nowOwn(before: string | null, after: string, own: string | null): string[] {
  const kept = ownLines(own).filter(l => holds(after, l))
  return [...kept, ...noteLines(after).filter(l => !holds(before ?? '', l) && !kept.some(k => fold(k) === fold(l)))]
}
export const droppedOwn = (next: string, own: string | null): string[] => ownLines(own).filter(l => !holds(next, l))

export function sayRead(r: { undated: number, unknown: [string, number][], dates: { wrote: string, read: string } | null, skipped: string[] }): string[] {
  const many = (n: number) => (n > 1 ? ` (${n.toLocaleString('en-US')})` : ''), few = (list: string[], n: number) => (list.length > n ? `${list.slice(0, n).join(', ')} and ${list.length - n} more` : list.join(', '))
  return [
    ...(r.dates ? [`I read ${r.dates.wrote} as ${new Date(r.dates.read).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })}.`] : []),
    ...(r.undated ? [`${r.undated === 1 ? 'One you sent has' : `${r.undated.toLocaleString('en-US')} you sent have`} no date. They come in, but Results can't count them until they have one.`] : []),
    ...(r.unknown.length ? [`I don't know ${r.unknown.length === 1 ? 'this status' : 'these statuses'}, so I went by the rest of the row and kept your word in its notes: ${few(r.unknown.map(([w, n]) => `${w}${many(n)}`), 6)}.`] : []),
    ...(r.skipped.length ? [`Left out: ${few(r.skipped, 3)}.`] : []),
  ]
}

const STREET = /\b(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|pkwy|parkway|hwy|highway|way|plaza|court|ct|circle|suite|floor)\b/i
export function placeOf(at: string): { kind: 'link' } | { kind: 'map' | 'phone', href: string } | { kind: 'words' } {
  if (/^https?:\/\//.test(at)) return { kind: 'link' }
  const phone = /\+?\(?\d[\d\s().-]{8,16}\d/.exec(at)?.[0]
  if (phone && /^\+?\d{10,13}$/.test(phone.replace(/[\s().-]/g, ''))) return /\b(you|your|yours|zoom|teams|webex|meeting id|passcode|pin)\b/i.test(at) ? { kind: 'words' } : { kind: 'phone', href: `tel:${phone.replace(/[\s().-]/g, '')}` }
  if (/\b(get|ask|need|find out|confirm|waiting)\b.{0,30}\baddress\b|\baddress\b.{0,30}\b(to come|later|tbd|unknown|not given)\b/i.test(at)) return { kind: 'words' }
  const bare = at.replace(/\s*\([^)]*\)/g, '').trim()
  return /\d/.test(bare) && (STREET.test(bare) || /\b[A-Z]{2} \d{5}\b/.test(bare)) ? { kind: 'map', href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(bare)}` } : { kind: 'words' }
}
const THERE = /\b(in person|on ?site|office|shop|store|site|warehouse|plant|clinic|hospital|school|campus|yard|restaurant|branch|building|lobby|front desk)\b/i, AFAR = /\b(call|phone|video|zoom|teams|meet link|link|online|virtual|remote)/i
export const goThere = (m: { link: string | null, travel: number | null }): boolean => m.travel !== null || (m.link !== null && (k => k === 'map' || (k === 'words' && !AFAR.test(m.link!) && (STREET.test(m.link!) || THERE.test(m.link!))))(placeOf(m.link).kind))
const EARLY = 10
export const leaveBy = (m: { starts: string, travel: number | null }): string | null => (m.travel === null ? null : new Date(Date.parse(m.starts) - (m.travel + EARLY) * 60_000).toISOString())
export const whereLine = (m: { link: string | null, travel: number | null }): string | null => {
  const at = m.link && `${goThere(m) ? 'Where' : placeOf(m.link).kind === 'link' ? 'Join' : 'How'}: ${m.link}`
  return [at, m.travel === null ? null : `It takes ${m.travel} minutes to get there.`].filter(Boolean).join('\n') || null
}
export const formWords = (onForm: string | null): string | null => {
  if (onForm === null) return null
  const f = JSON.parse(onForm) as { question: string, boxes?: Record<string, string> }, boxes = [...new Set(Object.values(f.boxes ?? {}))]
  return `The form asks: “${f.question}”${boxes.length ? `, ${boxes.join(' / ')}` : ''}`
}
