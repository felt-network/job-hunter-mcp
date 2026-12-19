import { PHONE_KEY } from './phone.ts'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { type Db, inTx, openDb } from './db.ts'
import { type Hunt, Refusal } from './hunt.ts'

const STAYS = ['home', 'feed_token', PHONE_KEY], TAKEN = 'backed_up_at'
export type InBackup = { jobs: number, meetings: number, answers: number, taken: string | null }

function inNewFolder<T>(run: (file: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'job-hunter-'))
  try { return run(join(dir, 'copy.db')) }
  finally { rmSync(dir, { recursive: true, force: true }) }
}
const tables = (db: Db): string[] => (db.prepare(`select name from sqlite_master where type = 'table' and name not like 'sqlite_%'`).all() as { name: string }[]).map(t => t.name)
const columns = (db: Db, table: string): string[] => (db.prepare(`select name from pragma_table_info(?)`).all(table) as { name: string }[]).map(c => c.name)
const inside = (db: Db): InBackup => {
  const n = (t: string) => (db.prepare(`select count(*) n from ${t}`).get() as { n: number }).n
  return { jobs: n('jobs'), meetings: n('meetings'), answers: n('answers'), taken: (db.prepare('select value from settings where key = ?').get(TAKEN) as { value: string } | undefined)?.value ?? null }
}

export const backup = (hunt: Hunt): Buffer => inNewFolder((file) => {
  hunt.db.prepare('vacuum into ?').run(file)
  const copy = new DatabaseSync(file)
  copy.prepare('insert or replace into settings (key, value) values (?, ?)').run(TAKEN, hunt.now().toISOString())
  copy.exec('pragma secure_delete = on'); copy.prepare('delete from settings where key = ?').run(PHONE_KEY)
  copy.close()
  return readFileSync(file)
})

function opened<T>(bytes: Buffer, run: (db: Db, file: string) => T): T {
  const no = () => new Refusal('That isn\'t a backup made here.', 'A backup comes from Setup, or from job-hunter-mcp backup.')
  if (bytes.subarray(0, 15).toString('latin1') !== 'SQLite format 3') throw no()
  return inNewFolder((file) => {
    writeFileSync(file, bytes, { mode: 0o600 })
    const raw = new DatabaseSync(file)
    let ours = false
    try { ours = (raw.prepare('pragma user_version').get() as { user_version: number }).user_version > 0 && ['jobs', 'events', 'settings'].every(t => tables(raw).includes(t)) }
    catch { throw no() }
    finally { raw.close() }
    if (!ours) throw no()
    const db = openDb(file)
    try { return run(db, file) }
    finally { db.close() }
  })
}
export function keepCopy(hunt: Hunt, home: string): string | null {
  if (hunt.allJobs().length + hunt.answers().length === 0) return null
  const file = join(home, `before-restore-${hunt.now().toISOString().replace(/[:.]/g, '-')}.db`)
  writeFileSync(file, backup(hunt), { mode: 0o600 })
  return file
}
export const lookInside = (bytes: Buffer): InBackup => opened(bytes, inside)

export const restore = (hunt: Hunt, bytes: Buffer): InBackup => opened(bytes, (from) => {
  const db = hunt.db, all = tables(db), kept = new Map(STAYS.map(k => [k, hunt.setting(k)]))
  inTx(db, () => {
    db.exec('pragma defer_foreign_keys = on')
    for (const t of all) db.exec(`delete from ${t}`)
    for (const t of all) {
      const cols = columns(db, t), put = db.prepare(`insert into ${t} (${cols.join(', ')}) values (${cols.map(() => '?').join(', ')})`)
      for (const row of from.prepare(`select ${cols.join(', ')} from ${t}`).iterate() as Iterable<Record<string, string | number | null>>) put.run(...cols.map(c => row[c]!))
    }
    for (const [k, v] of [...kept, [TAKEN, null] as const]) hunt.set(k, v)
  })
  return inside(from)
})
