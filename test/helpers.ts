import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS, openDb } from '../src/db.ts'
import { Hunt } from '../src/hunt.ts'
import { sameHours } from '../src/rules.ts'

export const ZONE = 'America/Denver'
export const NOW = '2026-03-04T16:00:00.000Z'
export function aHunt(at = NOW): { hunt: Hunt, clock: { now: string } } {
  const clock = { now: at }, hunt = new Hunt(openDb(':memory:'), () => new Date(clock.now), ZONE)
  hunt.setRules({ name: 'Sam', agent_applies: 'itself', titles: ['Product Engineer'], remote: 'any', hours: sameHours([1, 2, 3, 4, 5], '10:00', '17:00') })
  return { hunt, clock }
}
export const ASHBY = 'https://jobs.ashbyhq.com/acme/11111111-2222-3333-4444-555555555555'
export const answerWith = (routes: Record<string, unknown>) => (async (url: string | URL | Request) => {
  const key = Object.keys(routes).find(k => String(url).includes(k))
  if (!key) return new Response('{}', { status: 404 })
  const r = routes[key]
  return r instanceof Response ? r.clone() : new Response(typeof r === 'string' ? r : JSON.stringify(r), { status: 200 })
}) as typeof fetch
export function anOldFile(version: number, fill: (db: DatabaseSync) => void): string {
  const path = join(mkdtempSync(join(tmpdir(), 'jh-')), 'hunt.db'), db = new DatabaseSync(path)
  for (const m of MIGRATIONS.slice(0, version)) { if (typeof m === 'string') db.exec(m); else m(db) }
  db.exec(`pragma user_version = ${version}`)
  fill(db); db.close()
  return path
}
