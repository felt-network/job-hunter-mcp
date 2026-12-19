import { crc32 } from 'node:zlib'

const MONTH = '(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\\.?', WHEN = `(?:${MONTH}\\s+|\\d{1,2}/)?(?:19|20)\\d\\d`
const DATED = new RegExp(`^(.*?)\\s*(?:\\||\\t|\\s{2,}|,|\\(|\\s[-–—]\\s|\\s)\\s*(${WHEN}(?:\\s*(?:[-–—]|to)\\s*(?:${WHEN}|present|now|current|today))?)\\)?$`, 'i')
const SECTION = /^(summary|profile|objective|about( me)?|experience|(work|professional|relevant|employment) (experience|history)|employment|education|skills|(technical |key |core )?skills|licen[cs]es?( (and|&) (training|certifications?))?|certifications?|training|projects|publications|awards|volunteer(ing)?( (work|experience))?|languages|interests|references)$/i
const BULLET = /^\s*(?:[-•*▪◦●‣]|–)\s+/

const ONE_PARAGRAPH = /^((?:[\p{L}'’.-]+\s+){1,4}[\p{L}'’.-]+)\s*(?:[,|·•]|\s[-–—]\s)\s*(.+)$/u

export type Block = { is: 'name' | 'title' | 'contact' | 'section' | 'role' | 'bullet' | 'words', text: string } | { is: 'job', text: string, when: string }
const isSection = (l: string): boolean => { const t = l.replace(/^#+\s*/, '').replace(/:$/, '').trim(); return !BULLET.test(l) && (/^#{1,3}\s/.test(l) || SECTION.test(t) || (t.length <= 45 && /\p{Lu}{5}/u.test(t) && t === t.toUpperCase() && !/[\d@,]/.test(t))) }
const ONLY_DATES = new RegExp(`^\\(?(${WHEN}(?:\\s*(?:[-–—]|to)\\s*(?:${WHEN}|present|now|current|today))?)\\)?$`, 'i'), CONTACT = /@|\(?\d{3}\)?[ .-]\d{3}|https?:|linkedin|\||·|•|\b[\w-]+\.(com|net|org|io|dev|me|co)\b|,\s*[A-Z]{2}\b/i, LABEL = /^[A-Z][^.:!?]{1,32}:\s+\S/
export function blocksOf(text: string): Block[] {
  const out: Block[] = []
  let top = true, gap = false, before = ''
  for (const raw of text.replace(/\r/g, '').split('\n').map(l => l.replace(/\*\*|__/g, '').replace(/\s+$/, ''))) {
    const line = raw.trim(), last = out.at(-1), dates = ONLY_DATES.exec(line)
    if (line === '') { gap = out.length > 0; continue }
    const open = /[\p{L}\d]-$/u.test(before) || before.length >= 60 && !/[.:!?]$/.test(before), runs = last && (last.is === 'bullet' || last.is === 'words') && !BULLET.test(raw) && !isSection(raw) && !LABEL.test(line) && !dates
    const pasted = !last && line.length > 70 ? ONE_PARAGRAPH.exec(line) : null
    if (pasted) { out.push({ is: 'name', text: pasted[1]! }, { is: 'words', text: pasted[2]! }); top = false }
    else if (!last) out.push({ is: 'name', text: line.replace(/^#+\s*/, '') })
    else if (isSection(raw) && !(top && out.length === 1 && !gap && !SECTION.test(line.replace(/:$/, '')))) { out.push({ is: 'section', text: line.replace(/^#+\s*/, '').replace(/:$/, '') }); top = false }
    else if (top && line.length <= 160 && CONTACT.test(line) && !BULLET.test(raw) && !/[.!?]$/.test(line) && !(line.length > 90 && !/[|·•]/.test(line))) { if (last.is === 'contact') last.text += ` | ${line}`; else out.push({ is: 'contact', text: line }) }
    else if (top && out.length <= 2 && line.length <= 70 && !BULLET.test(raw) && !dates) out.push({ is: 'title', text: line })
    else if (BULLET.test(raw)) { out.push({ is: 'bullet', text: raw.replace(BULLET, '').trim() }); top = false }
    else if (dates && last.is === 'words' && last.text.length <= 90) out[out.length - 1] = { is: 'job', text: last.text, when: dates[1]! }
    else if (runs && (gap ? open && /^[a-z]/.test(line) || before.length >= 95 && !DATED.test(line) && (open || last.is === 'bullet' && line.length >= 40) : open || (last.is === 'bullet' && /^\s{2,}/.test(raw)))) last.text += /\w-$/.test(last.text) && /^[a-z]/.test(line) ? line : ` ${line}`
    else {
      const m = line.length <= 110 ? DATED.exec(line) : null
      top = false
      if (m?.[1] && !/[.;:]$/.test(m[1])) out.push({ is: 'job', text: m[1].replace(/[\s|,–—-]+$/, ''), when: m[2]! })
      else out.push({ is: last.is === 'job' && line.length <= 70 && !/[.!?]$/.test(line) ? 'role' : 'words', text: line })
    }
    gap = false; before = raw
  }
  return out
}

const esc = (t: string): string => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const run = (t: string, look = ''): string => `<w:r>${look ? `<w:rPr>${look}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`
const para = (style: string, inner: string): string => `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${inner}</w:p>`
const STYLE = { name: 'Title', title: 'Subtitle', contact: 'Contact', section: 'Heading1', role: 'Role', bullet: 'ListBullet', words: 'Normal' } as const
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

const style = (id: string, name: string, ppr: string, rpr = '', next = 'Normal'): string => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="${next}"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`
const styles = (right: number): string => `${XML}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[
  style('Title', 'Title', '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>', '<w:b/><w:sz w:val="40"/><w:szCs w:val="40"/>'),
  style('Subtitle', 'Subtitle', '<w:spacing w:after="20"/>', '<w:sz w:val="24"/><w:szCs w:val="24"/>'),
  style('Contact', 'Contact', '<w:spacing w:after="20"/>', '<w:color w:val="404040"/>'),
  style('Heading1', 'heading 1', '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="808080"/></w:pBdr><w:spacing w:before="260" w:after="100"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="23"/><w:szCs w:val="23"/>'),
  style('Job', 'Job', `<w:keepNext/><w:tabs><w:tab w:val="right" w:pos="${right}"/></w:tabs><w:spacing w:before="120" w:after="0"/>`),
  style('Role', 'Role', '<w:keepNext/><w:spacing w:after="40"/>', '<w:i/>'),
  style('ListBullet', 'List Bullet', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="30"/>', '', 'ListBullet'),
].join('')}</w:styles>`
const NUMBERING = `${XML}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="300"/></w:tabs><w:ind w:left="300" w:hanging="220"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006', TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml'
export const DOCX = `${TYPE}.document`

export function resumeFile(text: string, letter: boolean): Buffer {
  const [wide, high] = letter ? [12240, 15840] : [11906, 16838], edge = 1080, right = wide - 2 * edge, all = blocksOf(text), name = all[0]?.text ?? 'Resume'
  const body = all.map(b => (b.is === 'job' ? para('Job', `${run(b.text, '<w:b/>')}<w:r><w:tab/></w:r>${run(b.when)}`) : para(STYLE[b.is], b.is === 'words' && LABEL.test(b.text) ? run(b.text.slice(0, b.text.indexOf(':') + 1), '<w:b/>') + run(b.text.slice(b.text.indexOf(':') + 1)) : run(b.text)))).join('')
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${TYPE}.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${XML}<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(name)}, resume</dc:title><dc:creator>${esc(name)}</dc:creator></cp:coreProperties>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="r1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="r2" Type="${REL}/numbering" Target="numbering.xml"/></Relationships>`,
    'word/document.xml': `${XML}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="${wide}" w:h="${high}"/><w:pgMar w:top="${edge}" w:right="${edge}" w:bottom="${edge}" w:left="${edge}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/styles.xml': styles(right), 'word/numbering.xml': NUMBERING,
  })
}
export const resumeName = (text: string, word = 'Resume'): string => { const n = (blocksOf(text)[0]?.text ?? '').replace(/[^\p{L}\p{M}' .-]/gu, '').trim().slice(0, 60); return `${n && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()) : n || 'My'} ${word}.docx` }

function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [], index: Buffer[] = []
  let at = 0
  for (const [path, words] of Object.entries(files)) {
    const name = Buffer.from(path), data = Buffer.from(words), head = Buffer.alloc(26)
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(0x21, 8); head.writeUInt32LE(crc32(data), 10); head.writeUInt32LE(data.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(name.length, 22)
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), head, name, data]), tail = Buffer.alloc(14)
    tail.writeUInt32LE(at, 10)
    index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail, name])); parts.push(local); at += local.length
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(index.length, 8); end.writeUInt16LE(index.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, list, end])
}
