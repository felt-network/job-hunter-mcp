import { likeness } from './text.ts'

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

export type Piece = { text: string, how: 'same' | 'out' | 'in' }
/** One sentence beside its old self, as one line: what stayed, what went, what came in. */
export function wordByWord(was: string, now: string): Piece[] {
  const a = was.split(' '), b = now.split(' '), long = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i]![j] = same(a[i]!) === same(b[j]!) ? long[i + 1]![j + 1]! + 1 : Math.max(long[i + 1]![j]!, long[i]![j + 1]!)
  const out: Piece[] = [], put = (text: string, how: Piece['how']): void => { const last = out.at(-1); if (last?.how === how) last.text += ` ${text}`; else out.push({ text, how }) }
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(a[i]!) === same(b[j]!)) { put(b[j]!, 'same'); i++; j++ }
    else if (j >= b.length || (i < a.length && long[i + 1]![j]! >= long[i]![j + 1]!)) put(a[i++]!, 'out')
    else put(b[j++]!, 'in')
  }
  return out
}
const numbers = (l: string): string => (l.match(/\d[\d,.]*/g) ?? []).sort().join(' ')
/** A sentence that opens differently or counts differently may say more or less than it did, so it is read first. */
export const claimMoved = (c: Change): boolean => c.was !== null && c.now !== null && (same(c.was.split(' ')[0]!) !== same(c.now.split(' ')[0]!) || numbers(c.was) !== numbers(c.now))
