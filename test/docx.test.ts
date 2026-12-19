import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import { test } from 'node:test'
import { type Block, blocksOf, resumeFile, resumeName } from '../src/docx.ts'

const TYPED = `SAM RIVERA
Reno, NV | 775-555-0148 | sam@example.com

Journeyman Plumber

SUMMARY
Plumber with nine years in the trade, mostly commercial work and
hospitals.

EXPERIENCE
Acme Plumbing | 2019 – November 2025
Journeyman Plumber
- Ran two crews on a wing that stayed open, with barriers up and
  the water never off
- Backflow tests

Oakline Mechanical | 2015 – 2019
Apprentice

EDUCATION
- GED`
const FROM_A_PDF = `Sam Rivera
Reno, NV (remote)

+1 775 555 0148

sam@example.com

Engineer with ten years in production: learning software at Acme, simulations at Oakline, and a founding engineer at
Beans, where the whole ordering system was mine from the first line.

EXPERIENCE
Acme (acme.example)

Nov 2022 – Present

Lead Engineer
• Moved the ordering system off a legacy stack one endpoint at a time, with old and new answers compared for a

month before the switch, and nobody outside the team noticed it happen.
• Built the part of the checkout where a NATS-

native queue holds each order.

Oakline

Mar 2019 – Oct 2022

Engineer

SKILLS
Languages: TypeScript, Ruby, SQL
Data: Postgres, Redis`
const is = (t: string) => blocksOf(t).map((b): string => (b.is === 'job' ? `job ${b.text} / ${b.when}` : b.is)), letters = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, ''), said = (b: Block[]) => b.map(x => (x.is === 'job' ? x.text + x.when : x.text)).join('')

test('a typed resume becomes its parts, with a wrapped line joined up again', () => {
  assert.deepEqual(is(TYPED), ['name', 'contact', 'title', 'section', 'words', 'section', 'job Acme Plumbing / 2019 – November 2025', 'role', 'bullet', 'bullet', 'job Oakline Mechanical / 2015 – 2019', 'role', 'section', 'bullet'])
  assert.equal(blocksOf(TYPED)[8]!.text, 'Ran two crews on a wing that stayed open, with barriers up and the water never off')
})
test('text out of a PDF, with dates on their own lines and sentences cut in half, comes back together', () => {
  const b = blocksOf(FROM_A_PDF)
  assert.deepEqual(is(FROM_A_PDF), ['name', 'contact', 'words', 'section', 'job Acme (acme.example) / Nov 2022 – Present', 'role', 'bullet', 'bullet', 'job Oakline / Mar 2019 – Oct 2022', 'role', 'section', 'words', 'words'])
  assert.equal(b[1]!.text, 'Reno, NV (remote) | +1 775 555 0148 | sam@example.com'); assert.match(b[6]!.text, /for a month before/); assert.match(b[7]!.text, /a NATS-native queue/)
})
test('not a word is lost, added or moved', () => {
  for (const t of [TYPED, FROM_A_PDF, 'Just a name', 'Ann Lee\n\nI clean offices. Ten years. Ask Mrs. Boe, 775-555-0101.\n\nACLS, BLS\nCCRN, 2021\n* Nights & weekends <any>']) assert.equal(letters(said(blocksOf(t))), letters(t))
})
test('the file is a whole zip with the words in it, safe from markup', () => {
  const f = resumeFile('Ann Đặng\n\n- Nights & <weekends>', true), end = f.length - 22
  assert.equal(f.readUInt32LE(end), 0x06054b50); let at = f.readUInt32LE(end + 16); const files: Record<string, string> = {}
  for (let i = 0; i < f.readUInt16LE(end + 10); i++) {
    const size = f.readUInt32LE(at + 24), n = f.readUInt16LE(at + 28), name = f.toString('utf8', at + 46, at + 46 + n), start = f.readUInt32LE(at + 42), data = f.subarray(start + 30 + n, start + 30 + n + size)
    assert.equal(f.readUInt32LE(start), 0x04034b50); assert.equal(crc32(data), f.readUInt32LE(at + 16), name); files[name] = data.toString(); at += 46 + n
  }
  assert.match(files['word/document.xml']!, /Ann Đặng[^]*Nights &amp; &lt;weekends&gt;/); assert.match(files['word/document.xml']!, /w:w="12240"/); assert.ok(files['[Content_Types].xml'] && files['word/styles.xml'] && files['_rels/.rels'])
  assert.deepEqual([resumeName(TYPED), resumeName("ann o'neil-đặng\n"), resumeName('')], ['Sam Rivera Resume.docx', "ann o'neil-đặng Resume.docx", 'My Resume.docx'])
})

test('a CV pasted as one paragraph still gives the person\'s name, not the whole first line', () => {
  const text = 'Sophie Hartley, Manchester M21, 07700 900142, sophie@example.com. Marketing Executive at Bramley Outdoor since 2022, running the weekly email and the social channels.'
  assert.equal(resumeName(text, 'CV'), 'Sophie Hartley CV.docx')
  const [name, rest] = blocksOf(text)
  assert.deepEqual([name, rest?.is], [{ is: 'name', text: 'Sophie Hartley' }, 'words'])
  assert.match(rest!.text, /^Manchester M21, .*channels\.$/)
})
