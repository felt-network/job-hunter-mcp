export type Need = 'transfer' | 'new'
export type Word = { says: 'yes' | 'no' | 'maybe', line: string }

const ABOUT = /\bvisas?\b(?!\s*(card|\/|,? ?master|,? ?amex))|\bh-?1-?b\b|\b(work|employment|immigration|employer)[- ](visa |permit |authori[sz]ation )?sponsor\w*|\bsponsorship\b|\bsponsor\w* .{0,40}\b(work|employment|immigration|applicants?|candidates?|individuals|permits?)\b|\b(eligible|valid) work permit\b|\bimmigration (support|assistance)\b/i
const OTHER = /\b(executive|event|corporate|brand|c-suite|champion|conference|customer|project|program|adoption|deal|internal|leadership|clinical trial|sports?|media|partner) sponsor|\bsponsorship (opportunit|deal|package|revenue|sales|activation|strategy|program)|\bsponsors? of|\btravel\b.*\bvisas?\b|\bvisas?\b.*\btravel\b|master ?card|card networks?|\bmobility cost|\bsponsor\w* from\b/i
const TRANSFER = /\btransfers?\b|\btake over\b|\btaking over\b/i
const N = String.raw`(?:not|unable|no|cannot|can't|won't|isn't|aren't|doesn't|don't|without|never|ineligible|neither|nor)`, NOT = new RegExp(`\\b${N}\\b`, 'i')
const REFUSES = new RegExp(String.raw`\b${N}\b.{0,75}\b(?:sponsor(?:ship|ing|s)?\b|visas? (?:support|transfer))|\bsponsor(?:ship|ing)?\b.{0,60}\b${N}\b.{0,25}\b(?:available|offered|provided?|eligible|possible|supported|able|included)\b|\bwithout visa support\b|\bsponsor(?:ship)?\b.{0,40}\bunavailable\b`, 'i')
const YES = /\b(we|will|do|does|can|willing to|able to|happy to|open to|currently|also|may|happily|gladly)\b.{0,30}\b(sponsor|consider sponsoring|support|offer|provide|assist)\b|\bsponsorship\b.{0,25}\b(is |are )?(available|offered|provided|possible|considered)\b|\b(visa|immigration)( support| assistance|\/sponsorship)\b/i
const HEDGED = /\b(not guaranteed|case[- ]by[- ]case|depend\w*|some roles|certain roles|for every|all roles|based on|may be|consider(ed|ing)?|outside of|exception)\b/i
const ONLY_HERE = /\b(must|required to|requires?|only|need to) (be |have |hold |to be )?(a |an )?.{0,30}\b(u\.?\s?s\.? ?citizens?|united states citizens?|citizens? of the u|green card|permanent residents?|u\.?s\.? persons?)\b|\b(u\.?\s?s\.? ?|united states )citizenship (is )?(a )?(required|must|mandatory)|\b(u\.?s\.? persons?|us citizens?) only\b/i
const ANYONE = /\b(regardless|all applicants|without regard|equal opportunity|protected|discriminat\w*|national origin|citizenship status|veteran)\b/i

export function sponsors(text: string, need: Need): Word | null {
  const parts = text.replace(/<[^>]+>/g, ' ').replace(/[‘’]/g, '\'').replace(/\bU\.\s?S\.(?=[\s)-])/g, 'US').split(/\n+|(?<=[.!?;])\s+(?=[A-Z*•-])|\s[•·]\s/).map(s => s.replace(/^[-•*\s]+/, '').trim()).filter(Boolean), got: Word[] = []
  for (const line of parts) {
    if (ONLY_HERE.test(line) && !ANYONE.test(line)) { got.push({ says: 'no', line }); continue }
    if (!ABOUT.test(line) || OTHER.test(line)) continue
    const moves = line.split(/,? (?:but|however|although)\b|;/i).find(p => TRANSFER.test(p))
    if (moves) { got.push({ says: NOT.test(moves) ? 'no' : need === 'transfer' ? /\binquire\b/i.test(moves) ? 'maybe' : 'yes' : NOT.test(line) ? 'no' : 'maybe', line }); continue }
    if (/\?\s*\*?$/.test(line)) continue
    if (HEDGED.test(line) || /\b(eligible|valid) work permit\b|\binquire\b/i.test(line)) got.push({ says: 'maybe', line })
    else if (REFUSES.test(line)) got.push({ says: 'no', line })
    else if (YES.test(line) && !NOT.test(line)) got.push({ says: 'yes', line })
  }
  return got.find(w => w.says === 'yes') ?? got.find(w => w.says === 'maybe') ?? got[0] ?? null
}
