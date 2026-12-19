import { openDb } from '../src/db.ts'
import { Hunt } from '../src/hunt.ts'

export const ZONE = 'America/Denver'
export const NOW = '2026-03-04T16:00:00.000Z'
export function aHunt(at = NOW): { hunt: Hunt, clock: { now: string } } {
  const clock = { now: at }, hunt = new Hunt(openDb(':memory:'), () => new Date(clock.now), ZONE)
  hunt.setRules({ name: 'Sam', agent_applies: 'itself', titles: ['Product Engineer'], remote: 'any' })
  return { hunt, clock }
}
export const ASHBY = 'https://jobs.ashbyhq.com/acme/11111111-2222-3333-4444-555555555555'
export const answerWith = (routes: Record<string, unknown>) => (async (url: string | URL | Request) => {
  const key = Object.keys(routes).find(k => String(url).includes(k))
  if (!key) return new Response('{}', { status: 404 })
  const r = routes[key]
  return r instanceof Response ? r.clone() : new Response(typeof r === 'string' ? r : JSON.stringify(r), { status: 200 })
}) as typeof fetch
