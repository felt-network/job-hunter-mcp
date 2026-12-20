import { stateOf } from './states.ts'
import { type Land, US as USA } from './land.ts'
import { fold } from './text.ts'
import { localDate, localTime } from './time.ts'

type Basic = { key: string, ask: string, quiet?: true, hint?: string, private?: boolean, is: RegExp, like?: RegExp }
const BASICS: Basic[] = [
  { key: 'name', ask: 'Full name', is: /^(your |legal |candidate )?(full |legal |first (and|&) last )*name( (legal|preferred) name| as (it is |shown )?on (your|a) .{2,30})?$/ },
  { key: 'email', ask: 'Email', is: /^(your )?e ?mail( address)?$/ },
  { key: 'phone', ask: 'Phone', private: true, is: /^(your )?(mobile |cell |primary )?(phone|mobile|cell)( number)?$/ },
  { key: 'linkedin', ask: 'LinkedIn profile', hint: 'The whole link, if you have one', is: /^(your )?linked ?in( profile)?( url| link)?( page)?$/, like: /\blinked ?in\b/ },
  { key: 'sponsor', ask: 'Will you now or in the future require visa sponsorship?', hint: 'Yes or no', is: /^((if hired .{0,30})?(will|do|would) you (now|require|need).{0,70}\bsponsor\w*( .{0,80})?)$/, like: /\bsponsor(?!\w* (re)?locat)/ },
  { key: 'work', ask: 'Are you legally authorized to work in the United States?', hint: 'Or the country you\'re applying in', is: /^are you (currently |legally )*(authori[sz]ed|allowed|eligible|able|permitted|entitled) (currently |legally )*to work (lawfully )?(in|within) .{0,90}$|^(do|can) you (currently |already )?(have|hold) (the |a )?(legal |full |permanent |existing )*(right|permission|authori[sz]ation) to (live and )?work( (in|within) .{0,90})?$/, like: /\b(authori[sz]ed|eligible|permitted|right|legally able) to (legally )?work\b|\bwork (authorization|permit|eligibility)\b/ },
  { key: 'place', ask: 'City and state', hint: 'Written like Columbus, OH', is: /^(current |your )?(location|town or city|city (and )?state( or province)?( of residence)?|city state (province|zip|country).*)( of residence)?$|^(where|what city( and state)?) (are|do) you (currently )?(live|located|based|reside)( in)?$/, like: /\b(where|which|what)\b.{0,50}\b(do|are|will) you\b.{0,30}\b(live|located|based|reside|residing|work|working)\b/ },
  { key: 'street', ask: 'Street address', private: true, is: /^(current |home |mailing |street |residential )*address( line 1)?$|^what is your (current |home |mailing |street )*address$/, like: /\b(home|mailing|street|residen\w+|current) (street )?address\b/ },
  { key: 'zip', ask: 'Zip code', is: /^(zip|postal)( postal| zip)?( code)?$|^(post ?|eir|pin ?)code$/ },
  { key: 'country', ask: 'Country', is: /^(current )?country( of residence| region)?$/, like: /\b(what|which) country\b|\bcountry (of residence|do you)\b/ },
  { key: 'pay', ask: 'Desired pay', hint: 'What you\'d like, such as $24 an hour. Not the least you\'d take', is: /^what (salary|pay|compensation) (are you looking for|do you (want|expect))$|^(what (is|are) (your )?)?(your )?(desired|expected|target|minimum)( annual| base)* (salary|compensation|pay|wage|rate)( .{0,30})?$|^(what (is|are) )?(your )?(annual |base )?(salary|compensation|pay) (expectation|requirement|range|target)s?( .{0,40})?$/, like: /\b(salary|compensation|pay)\b.{0,30}\b(expect\w*|desire\w*|require\w*|target|range|looking)|\b(expect\w*|desire\w*|target)\b.{0,20}\b(salary|compensation|pay)\b/ },
  { key: 'start', ask: 'When can you start?', hint: 'For example, two weeks after an offer', is: /^(when|how soon) (can|could|would|are) you (be )?(able to |available to )?(start|begin)( .{0,30})?$|^(earliest |available |desired |preferred |possible |your )*(start date|date available)( .{0,20})?$|^what is your (earliest |available |desired |preferred |possible )*start date$/, like: /\b(start date|available to start|able to start|notice period|earliest)\b/ },
  { key: 'ticks', ask: 'May your agent tick the usual boxes for you?', hint: 'Most forms want a tick to say your answers are true, or that you\'ve read their privacy notice. Yes, or show me each one', is: /^may (your|the|my) agent tick the usual boxes for (you|me)$/ },
  { key: 'adult', quiet: true, ask: 'Are you at least 18 years old?', is: /^are you (at least |over )?18( years)?( of age| old)?( or (older|over))?$/ },
  { key: 'kin', quiet: true, ask: 'Do any of your relatives work here?', is: /^do any of your relatives work here$/, like: /\b(relatives?|family members?|first degree)\b.{0,80}\b(work|employed|employee)/ },
]
const HERE = /^(the|this|your|that|any) (country|location|state|role|position|job)/
const abroad = (q: string, land: Land): boolean => [...q.matchAll(/\b(?:in|within|for) (?=((?:the |this |your )?\w+(?: \w+)?))/g)].some(m => /\b(work|sponsorship|status|authorization|employment)( \w+)? $/.test(q.slice(0, m.index)) && /^(in|within)/.test(m[0]) && !HERE.test(m[1]!) && !land.home.test(m[1]!))
const FIRST = /^(your )?(legal |preferred )?(first|given)( or preferred| preferred)? name$/, LAST = /^(your )?(legal |preferred )?(last|family)( legal)? name$|^surname$/
const CITY = /^(current |home )?city( of residence| town)?$/
const A_STATE = '(?:(?:current|home|u ?s) )*(?:state|province)(?: (?:or )?(?:canadian )?(?:state|province|region|territory))?'
/** Asked about where they live now. Where they'd move, work, study or hold a licence is another question. */
const STATE = new RegExp(`^${A_STATE}$|^(?:(?:what|which) is )?(?:your )?${A_STATE} of residen(?:ce|cy)$|^(?:please (?:select|enter|choose|indicate|provide) )?(?:in )?(?:(?:which|what|the) )?${A_STATE}(?: (?:in which|where))? (?:(?:do|are) )?you (?:(?:currently|presently|now) )?(?:live|reside|living|residing|located|based|a resident)(?: (?:currently|now))?(?: in| of)?$`)

type Saved = { question: string, answer: string }
/** Whether they said an agent may agree to ordinary statements for them. null until they've been asked. */
export const mayTick = (saved: Saved[]): boolean | null => { const a = saved.find(x => basicOf(x.question)?.key === 'ticks'); return a ? /^\s*(yes|yep|yeah|sure|ok(ay)?|fine)\b/i.test(a.answer) : null }
const AGREE = /\b(i|you) (hereby )?(certify|acknowledge|agree|confirm|consent|understand|attest|affirm|have read)\b|\b(acknowledg\w+|certification|privacy (notice|policy|statement)|processing of personal data)\b/i, AGREED = /^(yes, )?(i )?(hereby )?(agreed?|acknowledged?|confirm(ed)?|consent(ed)?|accept(ed)?|certify|ticked)\b/i
export const mayTell = (saved: Saved[]): boolean | null => { const a = saved.find(x => /^(when|if) (a|the) form asks (if|whether) ai helped/.test(fold(x.question))); return a ? /^\s*(yes|yep|yeah|sure|ok(ay)?|fine)\b/i.test(a.answer) : null }
export const agrees = (question: string): boolean => AGREE.test(question)
export const agreedTo = (t: Told): boolean => agrees(t.question) || (t.answer.length < 25 && AGREED.test(t.answer))
export const basicOf = (question: string, land: Land = USA): { key: string, sure: boolean } | null => {
  const q = fold(question), b = BASICS.find(x => x.is.test(q)) ?? (q.length < 240 ? BASICS.find(x => x.like?.test(q)) : undefined)
  return b ? { key: b.key, sure: b.is.test(q) && !((b.key === 'work' || b.key === 'sponsor') && abroad(q, land)) && !/\bwithout\b|\bunable\b|\bwhat type\b|\bstatus\b.{0,12}$/.test(q) } : null
}
export const tellsFloor = (question: string, answer: string): boolean => /\b(pay|salary|rate|wage|compensation)\b/i.test(question) && /\d/.test(answer) && /\b(floor|lowest|minimum|bottom line|at (the )?(very )?least|no less than|(not|won'?t|wouldn'?t|never) (go |take |accept )?(below|under|less))\b/i.test(answer)
/** The ending of an email address that some forms refuse as too long, like .network. */
export const longEnding = (question: string, answer: string): string | null => (basicOf(question)?.key === 'email' ? /@\S+(\.[a-z]{7,})$/i.exec(answer.trim())?.[1] ?? null : null)
export const basicRank = (question: string): number => { const b = basicOf(question); return b?.sure ? BASICS.findIndex(x => x.key === b.key) : Infinity }
const inLand = (b: Basic, land: Land): Basic => {
  if (land === USA) return b
  if (b.key === 'work') return { ...b, ask: `Are you legally allowed to work in ${/^(United|Nether)/.test(land.name) ? 'the ' : ''}${land.name}?`, hint: 'Yes or no' }
  if (b.key === 'place') return { ...b, ask: land.states ? 'City and state or province' : 'Town or city', hint: `Written like ${land.town}` }
  if (b.key === 'zip') return { ...b, ask: land.post }
  if (b.key === 'pay') return { ...b, hint: `What you'd like, such as ${land.pay}. Not the least you'd take` }
  return b.key === 'start' ? { ...b, hint: 'Your notice period, if you have one: a month, say' } : b
}
export const missingBasics = (saved: Saved[], land: Land = USA): { question: string, hint: string | null, private: boolean }[] => {
  const have = new Set(saved.map(a => basicOf(a.question)).map(b => b?.key))
  return BASICS.filter(b => !b.quiet && !have.has(b.key)).map(b => inLand(b, land)).sort((a, b) => Number(a.ask.length > 25) - Number(b.ask.length > 25)).map(b => ({ question: b.ask, hint: b.hint ?? null, private: b.private ?? false }))
}

/** "Do you live in the United States?", which the town they gave already answers. Nothing wider, and nothing about moving or working there. */
const IN_US = /^(do you (currently |presently )?(live|reside)|are you (currently |presently )?(based|located|living|residing)|is your (current |primary )?residence) (with)?in (the )?(us|u s|usa|u s a|united states)( of america)?$/
export function basicAnswer<A extends Saved>(question: string, saved: A[], land: Land = USA): { answer: string, from: A, sure: boolean } | null | undefined {
  const q = fold(question.replace(/\(if you[^)]*\)/gi, ' ')), of = (key: string) => saved.find(a => { const b = basicOf(a.question); return b?.key === key && b.sure }) ?? saved.find(a => basicOf(a.question)?.key === key), own = saved.find(a => fold(a.question) === fold(question))
  if (own) return { answer: own.answer, from: own, sure: true }
  const name = FIRST.test(q) || LAST.test(q) ? of('name') : undefined
  if (name) { const w = name.answer.trim().split(/\s+/); return w.length < 2 ? null : { answer: FIRST.test(q) ? w[0]! : w.slice(1).join(' '), from: name, sure: w.length === 2 } }
  const place = CITY.test(q) || STATE.test(q) ? of('place') : undefined
  if (place && STATE.test(q) && !land.states) return null
  if (place) { const w = place.answer.split(',').map(x => x.trim()); return w.length < 2 ? { answer: place.answer, from: place, sure: false } : { answer: w[CITY.test(q) ? 0 : 1]!, from: place, sure: true } }
  if (FIRST.test(q) || LAST.test(q) || CITY.test(q) || STATE.test(q)) return null
  if (IN_US.test(q)) { const at = of('place'); return at && land.states && stateOf(at.answer) ? { answer: 'Yes', from: at, sure: true } : null }
  const b = basicOf(question, land)
  if (!b) return undefined
  const a = of(b.key)
  return a ? { answer: a.answer, from: a, sure: b.sure } : null
}

const STATES = new Map('AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming'.split(',').map(s => [fold(s.slice(0, 2)), fold(s.slice(3))]))
const US = /^(the )?(u ?s( ?a)?|united states( of america)?( u ?s( ?a)?)?)$/
const holds = (long: string, short: string) => ` ${long} `.includes(` ${short} `)

/** "Prefer not to say", "Decline to self identify": every form words it its own way, and it is always an answer. */
export const notSaying = (s: string): boolean => /\b(not|don t) (wish |want |willing |wishing )?(to )?(say|answer|share|disclose|specify|state|identify|respond|self identify|provide)\b|\brather not\b|^(i )?(decline|choose not)\b/.test(fold(s)) && !/\bif you\b/.test(fold(s))
export function boxFor(answer: string, boxes: string[], sure: boolean): string | null {
  const a = fold(answer), folded = boxes.map(b => ({ b, f: fold(b) })), only = (of: typeof folded) => (of.length === 1 ? of[0]!.b : null)
  const same = folded.find(x => x.f === a)
  const yes = /^(yes|no)\b/.exec(a)?.[1]
  if (same && (sure || !yes)) return same.b
  const rest = a.replace(/^(yes|no) ?/, '')
  if (folded.some(x => /^(yes|no)\b/.test(x.f))) return yes && sure ? only(folded.filter(x => x.f === yes)) ?? only(folded.filter(x => x.f.startsWith(`${yes} `))) : null
  if (notSaying(answer)) return only(folded.filter(x => notSaying(x.b)))
  if (US.test(a)) return only(folded.filter(x => US.test(x.f)))
  const state = fold(answer.split(',')[1] ?? answer), name = STATES.get(state) ?? state, code = [...STATES].find(([, n]) => n === name)?.[0], inStates = folded.filter(x => x.f === name || x.f === code || x.f === `${name} ${code}` || x.f === `${code} ${name}`)
  if (inStates.length === 1 && [...STATES.values()].includes(name)) return inStates[0]!.b
  return rest.length < 3 ? null : only(folded.filter(x => x.f.length > 2 && (holds(x.f, rest) || holds(rest, x.f))))
}

const KEEPS: [string, string][] = [
  ['America/New_York', 'CT DE DC FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC TN VT VA WV'], ['America/Chicago', 'AL AR FL IL IN IA KS KY LA MI MN MS MO NE ND OK SD TN TX WI'],
  ['America/Denver', 'CO ID KS MT NE NV NM ND OR SD TX UT WY'], ['America/Phoenix', 'AZ'], ['America/Los_Angeles', 'CA ID NV OR WA'], ['America/Anchorage', 'AK'], ['Pacific/Honolulu', 'HI'],
]
export function zoneDoubt(zone: string, saved: Saved[], now: Date): { place: string, zone: string } | null {
  const place = basicAnswer('City and state', saved)?.answer, after = place?.split(',')[1]?.replace(/[\d-]+\s*$/, '')
  if (!place || !after) return null
  const state = fold(after), code = STATES.has(state) ? state : [...STATES].find(([, name]) => name === state)?.[0]
  const kept = KEEPS.filter(([, states]) => code && states.toLowerCase().split(' ').includes(code)).map(([z]) => z), later = new Date(now.getTime() + 182 * 86_400_000), reads = (z: string) => [now, later].map(t => `${localDate(t, z)} ${localTime(t, z)}`).join()
  return kept.length === 0 || kept.some(z => reads(z) === reads(zone)) ? null : { place, zone: kept[0]! }
}
export const STORY = 120

export type Told = { question: string, answer: string, theirs?: boolean | undefined }
const FIRST_ASKED = /salary|compensation|\bpay\b|\brate\b|start date|when (can|could) you start|available to start|notice period|commut|relocat|on ?site|hybrid/i
const PAPERWORK = /sponsor|visa|immigration|authori[sz]|eligible to work|legally|citizen|worked (for|at)|previously employed|non-?disclosure/i
const askedRank = (t: Told): number => (FIRST_ASKED.test(t.question) ? 0 : PAPERWORK.test(t.question) ? 2 : 1)
export const toldOf = (j: { told: string | null, applied_at: string | null }): Told[] => (j.told === null ? [] : (JSON.parse(j.told) as Told[]).filter(t => !t.theirs || j.applied_at === null).sort((a, b) => askedRank(a) - askedRank(b)))
