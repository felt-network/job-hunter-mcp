export type Bit = { text: string, href?: string, strong?: boolean }
export type Block = { kind: 'head', text: string } | { kind: 'line', bits: Bit[] } | { kind: 'list', items: Bit[][] } | { kind: 'code', text: string }
/** One question to answer out loud, and the answer to open after. */
export type Card = { ask: string, answer: Block[] }

const HEAD = /^[^.?!]{2,80}:$/, MORE = /^-*\s*more\b[^.?!]{0,40}:?\s*-*$/i, ITEM = /^[-*•]\s+/, LABEL = /^([A-Z0-9][^.?!:/]{1,38}):\s+(?=\S)/, PRACTICE = /^practice\b[^.?!]{0,40}:$/i, ASK = /^Q[:.]\s+(?=\S)/, FENCE = /^```/, LINK = /https?:\/\/[^\s<>"')]*[^\s<>"').,;:!?]/g

function bits(line: string): Bit[] {
  const label = LABEL.exec(line), out: Bit[] = label ? [{ text: `${label[1]!}: `, strong: true }] : [], rest = label ? line.slice(label[0].length) : line
  let at = 0
  for (const m of rest.matchAll(LINK)) { if (m.index > at) out.push({ text: rest.slice(at, m.index) }); out.push({ text: m[0].replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), href: m[0] }); at = m.index + m[0].length }
  if (at < rest.length) out.push({ text: rest.slice(at) })
  return out
}
function blocks(lines: string[]): Block[] {
  const out: Block[] = []
  for (let i = 0; i < lines.length; i++) {
    const last = out.at(-1), l = lines[i]!.trim()
    if (FENCE.test(l)) { const end = lines.findIndex((x, n) => n > i && FENCE.test(x.trim())), to = end < 0 ? lines.length : end; out.push({ kind: 'code', text: lines.slice(i + 1, to).join('\n') }); i = to; continue }
    if (ITEM.test(l)) { const item = bits(l.replace(ITEM, '')); if (last?.kind === 'list') last.items.push(item); else out.push({ kind: 'list', items: [item] }) }
    else out.push(HEAD.test(l) ? { kind: 'head', text: l.slice(0, -1) } : { kind: 'line', bits: bits(l) })
  }
  return out
}
function cards(lines: string[]): Card[] {
  const out: { ask: string, under: string[] }[] = []
  for (const l of lines) if (ASK.test(l.trim())) out.push({ ask: l.trim().replace(ASK, ''), under: [] }); else out.at(-1)?.under.push(l)
  return out.map(c => ({ ask: c.ask, answer: blocks(c.under) }))
}
export function readNotes(text: string): { first: Block[], more: Block[], practice: Card[] } {
  let code = false
  const lines = text.split('\n').filter((l) => { if (FENCE.test(l.trim())) code = !code; return code || l.trim() !== '' }), find = (is: RegExp, from = 0) => lines.findIndex((l, i) => i >= from && is.test(l.trim()))
  const at = find(PRACTICE), asks = at < 0 ? -1 : find(ASK, at), after = at < 0 ? -1 : find(MORE, at + 1), end = after < 0 ? lines.length : after, has = asks === at + 1 && asks > 0
  const rest = has ? [...lines.slice(0, at), ...lines.slice(end)] : lines, cut = rest.findIndex((l, i) => i > 0 && MORE.test(l.trim())), practice = has ? cards(lines.slice(at + 1, end)) : []
  return cut < 0 ? { first: blocks(rest), more: [], practice } : { first: blocks(rest.slice(0, cut)), more: blocks(rest.slice(cut + 1)), practice }
}
