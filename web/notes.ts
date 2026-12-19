export type Bit = { text: string, href?: string, strong?: boolean }
export type Block = { kind: 'head', text: string } | { kind: 'line', bits: Bit[] } | { kind: 'list', items: Bit[][] }

const HEAD = /^[^.?!]{2,80}:$/, MORE = /^-*\s*more\b[^.?!]{0,40}:?\s*-*$/i, ITEM = /^[-*•]\s+/, LABEL = /^([A-Z0-9][^.?!:/]{1,38}):\s+(?=\S)/, LINK = /https?:\/\/[^\s<>"')]*[^\s<>"').,;:!?]/g

function bits(line: string): Bit[] {
  const label = LABEL.exec(line), out: Bit[] = label ? [{ text: `${label[1]!}: `, strong: true }] : [], rest = label ? line.slice(label[0].length) : line
  let at = 0
  for (const m of rest.matchAll(LINK)) { if (m.index > at) out.push({ text: rest.slice(at, m.index) }); out.push({ text: m[0].replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), href: m[0] }); at = m.index + m[0].length }
  if (at < rest.length) out.push({ text: rest.slice(at) })
  return out
}
function blocks(lines: string[]): Block[] {
  const out: Block[] = []
  for (const l of lines) {
    const last = out.at(-1)
    if (ITEM.test(l)) { const item = bits(l.replace(ITEM, '')); if (last?.kind === 'list') last.items.push(item); else out.push({ kind: 'list', items: [item] }) }
    else out.push(HEAD.test(l) ? { kind: 'head', text: l.slice(0, -1) } : { kind: 'line', bits: bits(l) })
  }
  return out
}
export function readNotes(text: string): { first: Block[], more: Block[] } {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean), cut = lines.findIndex((l, i) => i > 0 && MORE.test(l))
  return cut < 0 ? { first: blocks(lines), more: [] } : { first: blocks(lines.slice(0, cut)), more: blocks(lines.slice(cut + 1)) }
}
