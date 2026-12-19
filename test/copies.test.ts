import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { lookInside } from '../src/backup.ts'
import { copies, copyToday, keepCopy, MENDED, openHunt, readCopy } from '../src/copies.ts'
import { MIGRATIONS } from '../src/db.ts'
import { PHONE_KEY } from '../src/phone.ts'
import { Hunt } from '../src/hunt.ts'
import { aHunt } from './helpers.ts'

const newHome = () => mkdtempSync(join(tmpdir(), 'jh-'))
test('a copy is made once a day, an empty hunt has none, and only the last week is kept', () => {
  const home = newHome(), { hunt, clock } = aHunt()
  assert.equal(copyToday(hunt, home), false); hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  for (let d = 4; d <= 13; d++) { clock.now = `2026-03-${String(d).padStart(2, '0')}T16:00:00.000Z`; assert.deepEqual([copyToday(hunt, home), copyToday(hunt, home)], [true, false]) }
  assert.equal(copies(home).length, 7); assert.equal(lookInside(readCopy(home, '2026-03-13.db')!).jobs, 1); assert.equal(readCopy(home, '2026-03-04.db'), null)
  assert.equal(readCopy(home, '../hunt.db'), null); keepCopy(hunt, home); assert.equal(copies(home).length, 8)
})
test('before an update changes the file, the old one is copied', () => {
  const home = newHome(), was = MIGRATIONS.length - 1, db = new DatabaseSync(join(home, 'hunt.db'))
  for (const m of MIGRATIONS.slice(0, was)) { if (typeof m === 'string') db.exec(m); else m(db) }
  db.exec(`pragma user_version = ${was}`); db.prepare(`insert into settings (key, value) values (?, 'secret-of-the-phone')`).run(PHONE_KEY); db.close()
  openHunt(home).close(); openHunt(home).close()
  assert.deepEqual(copies(home).map(c => c.why), ['update']); assert.equal(readCopy(home, `before-update-${was}.db`)!.includes('secret-of-the-phone'), false)
})
test('a damaged file is set aside and the newest copy takes its place, and without a copy it says so', () => {
  const home = newHome(), hunt = new Hunt(openHunt(home)); hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent'); copyToday(hunt, home); hunt.db.close()
  writeFileSync(join(home, 'hunt.db'), Buffer.alloc(8192, 7))
  const back = new Hunt(openHunt(home)); assert.equal(back.allJobs().length, 1); assert.equal(back.setting(MENDED), copies(home)[0]!.taken); back.db.close()
  assert.equal(readdirSync(home).filter(n => n.startsWith('damaged-')).length, 1)
  const bare = newHome(); writeFileSync(join(bare, 'hunt.db'), Buffer.alloc(8192, 7)); assert.throws(() => openHunt(bare), /is damaged, and there is no copy/)
})
