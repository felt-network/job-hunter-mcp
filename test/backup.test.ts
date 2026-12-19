import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { backup, lookInside, restore } from '../src/backup.ts'
import { keepCopy } from '../src/copies.ts'
import { openDb } from '../src/db.ts'
import { fillDemo } from '../src/demo.ts'
import { Hunt } from '../src/hunt.ts'
import { aHunt, anOldFile } from './helpers.ts'

const everything = (h: Hunt, but: string[] = []) => Object.fromEntries((h.db.prepare(`select name from sqlite_master where type = 'table' and name not like 'sqlite_%'`).all() as { name: string }[]).map(({ name }) => [name, name === 'settings' ? h.db.prepare('select * from settings order by key').all().filter(r => !but.includes((r as { key: string }).key)) : h.db.prepare(`select * from ${name} order by rowid`).all()]))
const demo = () => { const { hunt } = aHunt(); fillDemo(hunt); return hunt }

test('a backup brought in on another computer is the same hunt, every table of it', () => {
  const a = demo(), b = new Hunt(openDb(':memory:'))
  b.saveJob({ company: 'Gone', role: 'After this' }, 'agent'); b.set('home', '/there'); a.set('home', '/here')
  const was = everything(a, ['home'])
  for (const t of ['jobs', 'events', 'meetings', 'holds', 'tasks', 'asks', 'answers', 'settings']) assert.ok(was[t]!.length > 0, `the demo has no ${t} to prove this with`)
  const file = backup(a), r = restore(b, file)
  assert.deepEqual(everything(b, ['home']), was)
  assert.equal(b.setting('home'), '/there')
  assert.deepEqual([r.jobs, r.meetings], [a.allJobs().length, was.meetings!.length])
  assert.equal(r.taken, a.now().toISOString())
  b.saveJob({ company: 'Next', role: 'Engineer' }, 'agent')
})
test('taking a backup changes nothing', () => {
  const a = demo(), was = everything(a)
  backup(a)
  assert.deepEqual(everything(a), was)
})
test('a backup from an older version still comes in', () => {
  const old = anOldFile(1, (db) => { db.exec(`insert into settings values ('resume', '{"text":"Old one","at":"2026-01-01T00:00:00.000Z","by":"you"}')`) })
  const { hunt } = aHunt()
  restore(hunt, readFileSync(old))
  assert.equal(hunt.resume()!.text, 'Old one')
})
test('a file that is no backup of ours is refused, and what was here stays', () => {
  const { hunt } = aHunt(), path = join(mkdtempSync(join(tmpdir(), 'jh-')), 'other.db'), other = new DatabaseSync(path)
  other.exec('create table songs (id integer primary key)'); other.close()
  hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  for (const bytes of [readFileSync(path), Buffer.from('company,role\nAcme,Engineer'), backup(hunt).subarray(0, 5000), Buffer.alloc(0)]) {
    assert.throws(() => lookInside(bytes)); assert.throws(() => restore(hunt, bytes))
  }
  assert.equal(hunt.allJobs().length, 1)
})
test('what was here is kept in a file before it is replaced, and an empty hunt keeps nothing', () => {
  const home = mkdtempSync(join(tmpdir(), 'jh-')), { hunt } = aHunt()
  assert.equal(keepCopy(hunt, home), null)
  hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  assert.equal(lookInside(readFileSync(keepCopy(hunt, home)!)).jobs, 1)
})
