import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { backup } from './backup.ts'
import { type Db, MIGRATIONS, openDb } from './db.ts'
import type { Hunt } from './hunt.ts'
import { PHONE_KEY } from './phone.ts'
import { localDate } from './time.ts'

const MOST = { day: 7, update: 3, restore: 3 }, NAME = /^(?:\d{4}-\d{2}-\d{2}|before-(update|restore)-[\dTZ-]+)\.db$/
export type Copy = { name: string, taken: string, why: keyof typeof MOST }
const folder = (home: string): string => join(home, 'copies')

export function copies(home: string): Copy[] {
  const dir = folder(home)
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter(n => NAME.test(n)).map(name => ({ name, taken: statSync(join(dir, name)).mtime.toISOString(), why: (NAME.exec(name)![1] ?? 'day') as Copy['why'] })).sort((a, b) => b.taken.localeCompare(a.taken))
}
export const readCopy = (home: string, name: string): Buffer | null => (copies(home).some(c => c.name === name) ? readFileSync(join(folder(home), name)) : null)

function keep(home: string, name: string, bytes: Buffer): string {
  const dir = folder(home), part = join(dir, `${name}.${process.pid}.part`)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(part, bytes, { mode: 0o600 }); renameSync(part, join(dir, name))
  for (const why of Object.keys(MOST) as Copy['why'][]) for (const old of copies(home).filter(c => c.why === why).slice(MOST[why])) rmSync(join(dir, old.name), { force: true })
  return join(dir, name)
}
const empty = (hunt: Hunt): boolean => hunt.allJobs().length + hunt.answers().length === 0
export const keepCopy = (hunt: Hunt, home: string): string | null => (empty(hunt) ? null : keep(home, `before-restore-${hunt.now().toISOString().replace(/[:.]/g, '-')}.db`, backup(hunt)))
export function copyToday(hunt: Hunt, home: string): boolean {
  const name = `${localDate(hunt.now(), hunt.rules().time_zone)}.db`
  if (existsSync(join(folder(home), name)) || empty(hunt)) return false
  keep(home, name, backup(hunt))
  return true
}
export function copyBeforeUpdate(home: string): boolean {
  const file = join(home, 'hunt.db')
  if (!existsSync(file)) return false
  const db = new DatabaseSync(file), part = join(home, `before-update.${process.pid}.part`)
  try {
    const at = (db.prepare('pragma user_version').get() as { user_version: number }).user_version, name = `before-update-${at}.db`
    if (at === 0 || at >= MIGRATIONS.length || existsSync(join(folder(home), name))) return false
    db.exec('pragma busy_timeout = 5000'); db.prepare('vacuum into ?').run(part)
    const copy = new DatabaseSync(part)
    copy.exec('pragma secure_delete = on'); copy.prepare('delete from settings where key = ?').run(PHONE_KEY); copy.close()
    keep(home, name, readFileSync(part))
    return true
  }
  finally { db.close(); rmSync(part, { force: true }) }
}

export const MENDED = 'mended'
const BROKEN = new Set([11, 26])
export function openHunt(home: string): Db {
  const file = join(home, 'hunt.db'), open = (): Db => { copyBeforeUpdate(home); return openDb(file) }
  try { return open() }
  catch (e) {
    if (!BROKEN.has((e as { errcode?: number }).errcode ?? 0)) throw e
    const last = copies(home)[0]
    if (!last) throw new Error(`The file your hunt is in, ${file}, is damaged, and there is no copy of it in ${folder(home)}. If you saved a backup, move that file away and run job-hunter-mcp restore with the backup.`)
    const now = new Date().toISOString()
    for (const tail of ['', '-wal', '-shm']) if (existsSync(file + tail)) renameSync(file + tail, join(home, `damaged-${now.replace(/[:.]/g, '-')}.db${tail}`))
    writeFileSync(file, readCopy(home, last.name)!, { mode: 0o600 })
    const db = open()
    db.prepare('insert or replace into settings (key, value) values (?, ?)').run(MENDED, last.taken)
    return db
  }
}
