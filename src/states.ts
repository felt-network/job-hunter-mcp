const NAMES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', 'district of columbia': 'DC',
}
const CODES = new Set(Object.values(NAMES)), LONG = new RegExp(`\\b(${Object.keys(NAMES).sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi')

export function statesIn(s: string): Set<string> {
  const t = s.replace(/\bwash\w*,?\s+d\.?\s?c\b\.?/gi, 'district of columbia')
  return new Set([...[...t.matchAll(/\b[A-Z]{2}\b/g)].map(m => m[0]).filter(c => CODES.has(c)), ...[...t.matchAll(LONG)].map(m => NAMES[m[1]!.toLowerCase()]!)])
}
export const inCodes = (place: string): string => place.replace(LONG, n => NAMES[n.toLowerCase()]!)
export const stateNamed = (place: string): string | null => NAMES[place.trim().toLowerCase()] ?? (CODES.has(place.trim()) ? place.trim() : null)
export const stateOf = (place: string): string | null => { const after = place.split(',').slice(1).join(',') || place; return [...statesIn(after)][0] ?? null }

const PAY = /\$|\bsalary\b|\bpay\b|\bcompensation\b|\bcompensated\b/i
const PEOPLE = /\b(resid(e|es|ing|ents?)|located|live|living|based|hires?|hired|hiring|employ\w*|candidates?|applicants?|eligible|work(ing)? from)\b/i
const NOT = /\b(not|unable|cannot|can't|don't|except|excluding|exclude[sd]?|other than|outside( of)?)\b/i
const LISTED = /\b(following|these|listed|approved|select|certain|one of)\b.{0,24}\b(states?|jurisdictions)\b|\b(currently )?hires? (only )?in\b|\bonly (hire|hiring|employ|consider)\w*\b/i

const towns = (s: string) => s.replace(/\b([A-Z][a-z]\w*),? \(?[A-Z]{2}\b\)?/g, (m, word: string) => (Object.keys(NAMES).some(n => n.split(' ').at(-1) === word.toLowerCase()) ? m : ' '))

export function shutsOut(text: string, state: string): string | null {
  const lines = text.split(/\n+/).map(l => l.replace(/^[-•*\s]+/, '').trim()).filter(Boolean)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.endsWith(':') && lines[i + 1] ? `${lines[i]} ${lines[i + 1]}` : lines[i]!
    for (const s of line.split(/(?<=[a-z)]\.)\s+(?=[A-Z*])/)) {
      const listed = statesIn(s)
      if (listed.size < 2 || PAY.test(s) || !PEOPLE.test(s)) continue
      const before = s.slice(0, Math.max(0, s.search(/:|\b(states?|locations)\b/)) || s.length)
      const refused = NOT.test(before) || /\bexcept\b|\bnot (eligible|able|considering|hiring|currently)\b|\bcan ?not be\b|\bunable to\b/i.test(s)
      if (refused ? statesIn(towns(s)).has(state) && !/\boutside( of)?\b/i.test(s) : LISTED.test(s) && !listed.has(state)) return s
    }
  }
  return null
}
