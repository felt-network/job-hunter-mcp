import { type Hunt, Refusal, type Resume } from './hunt.ts'
import { likeness } from './text.ts'

const KEY = 'resume_next'
/** A resume the agent changed. It is nobody's resume until the person says so. */
type Next = { text: string, why: string, at: string, no: string | null }
export type Change = { was: string | null, now: string | null }

const same = (l: string): string => l.toLowerCase().replace(/[‘’]/g, '\'').replace(/[^\p{L}\d$%+]+/gu, '')
const lines = (text: string): string[] => text.split('\n').flatMap(l => l.replace(/^\s*[-*•]\s+/, '').split(/(?<=[a-z\d)%]{2}[.;])\s+(?=[A-Z])/)).map(l => l.replace(/\s+/g, ' ').trim()).filter(l => same(l) !== '')
/** What is different, in the order of the new one, with what was taken out at the end. */
export function changes(old: string, next: string): Change[] {
  const a = lines(old), b = lines(next), inA = new Set(a.map(same)), inB = new Set(b.map(same)), gone = a.filter(l => !inB.has(same(l)))
  const fresh = b.filter(l => !inA.has(same(l))).map((now): Change => {
    const near = gone.map((l, i) => ({ i, like: likeness(l, now) })).sort((x, y) => y.like - x.like)[0]
    return near && near.like >= 0.5 ? { was: gone.splice(near.i, 1)[0]!, now } : { was: null, now }
  })
  return [...fresh, ...gone.map((was): Change => ({ was, now: null }))]
}

const kept = (hunt: Hunt): Next | null => { const n = hunt.setting(KEY); return n === null ? null : JSON.parse(n) as Next }
export function nextResume(hunt: Hunt): { text: string, why: string, at: string, changes: Change[] } | null {
  const n = kept(hunt), now = hunt.resume()
  if (!n || n.no !== null || !now) return null
  const diff = changes(now.text, n.text)
  return diff.length === 0 ? null : { text: n.text, why: n.why, at: n.at, changes: diff }
}
export const turnedDown = (hunt: Hunt): { at: string, why: string } | null => { const n = kept(hunt); return n?.no ? { at: n.no, why: n.why } : null }
export function proposeResume(hunt: Hunt, text: string, why: string): Change[] {
  const now = hunt.resume(), whole = text.trim()
  if (!now) throw new Refusal('There is no resume here to change. Save the one they gave you first, word for word.')
  if (why.trim() === '') throw new Refusal('Say in why what you changed, in a line or two they will read.')
  if (whole.length < now.text.length / 3) throw new Refusal('That is only part of a resume. Give the whole text, with your changes in it.')
  const diff = changes(now.text, whole)
  if (diff.length === 0) throw new Refusal('That says the same as the one they have.')
  hunt.set(KEY, JSON.stringify({ text: whole, why: why.trim(), at: hunt.now().toISOString(), no: null } satisfies Next))
  return diff
}
export function settleResume(hunt: Hunt, use: boolean): Resume | null {
  const n = kept(hunt)
  if (!n || n.no !== null) throw new Refusal('There is no changed resume waiting.')
  if (use) return hunt.saveResume(n.text, 'you')
  hunt.set(KEY, JSON.stringify({ ...n, no: hunt.now().toISOString() } satisfies Next))
  return hunt.resume()
}
