import { words } from './text.ts'

export type Text = { key: string, company: string, text: string | null }
export const SAMPLE = 12
const strip = (s: string): string => s.split(/(\s+)/).filter(w => w.length < 60 && !w.includes('://') && !w.includes('@')).join('')
const wordsOf = (s: string): Set<string> => new Set(words(strip(s)).filter(w => w.length > 1 && !/^\d/.test(w)))
const linesOf = (s: string): string[] => s.split(/\n+|(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean)

export function closeness(resume: string, wanted: Text[], others: Text[]): Map<string, number> {
  const all = new Map<string, { text: string, company: string }>(), at = new Map<string, number>()
  for (const l of wanted) if (l.text) { all.set(l.key, { text: l.text, company: l.company }); at.set(l.company, (at.get(l.company) ?? 0) + 1) }
  for (const l of others) if (l.text && !all.has(l.key) && (at.get(l.company) ?? 0) < SAMPLE) { all.set(l.key, { text: l.text, company: l.company }); at.set(l.company, (at.get(l.company) ?? 0) + 1) }
  const said = new Map<string, number>(), same = (company: string, line: string) => `${company}\n${line}`
  for (const l of all.values()) for (const x of new Set(linesOf(l.text))) said.set(same(l.company, x), (said.get(same(l.company, x)) ?? 0) + 1)
  const own = (l: { text: string, company: string }) => { const n = at.get(l.company)!; return n < 4 ? l.text : linesOf(l.text).filter(x => said.get(same(l.company, x))! <= Math.max(2, n * 0.3)).join('\n') }
  const bags = new Map([...all].map(([key, l]) => [key, wordsOf(own(l))])), used = new Map<string, number>()
  for (const b of bags.values()) for (const w of b) used.set(w, (used.get(w) ?? 0) + 1)
  const have = wordsOf(resume), least = Math.min(5, Math.max(2, bags.size / 200))
  const weight = (w: string) => { const n = used.get(w)!; return n < least ? 0 : Math.log(bags.size / n) ** 2 }
  const sum = (ws: Iterable<string>) => { let n = 0; for (const w of ws) n += weight(w); return n }
  return new Map(wanted.filter(l => l.text).map((l) => { const b = bags.get(l.key)!; return [l.key, sum([...b].filter(w => have.has(w))) / (sum(b) + 100) ** 0.7] }))
}
/** The most of a scan closeness ever reads: per company, the first SAMPLE postings that have text, in the order they came. */
export const sampled = (into: Map<string, Text[]>, list: Text[]): void => { for (const l of list) { const some = into.get(l.company) ?? []; if (l.text !== null && some.length < SAMPLE) { some.push({ key: l.key, company: l.company, text: l.text }); into.set(l.company, some) } } }
