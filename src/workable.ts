import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Fetch, Listing } from './boards.ts'
import type { Rules } from './rules.ts'
import { AGENT, NAME } from './site.ts'
import { stateOf, statesIn } from './states.ts'
import { fold, postingKey, readPay } from './text.ts'

const DOOR = 'https://jobs.workable.com/mcp', TITLES = 6, MOST = 12, FEW = 5, YEAR = 365
const COUNTRY = /^(us|usa|u s|u s a|united states|united states of america)$/

export type Ask = { query: string, location: string, workplace?: ['remote'] }
export function asks(rules: Pick<Rules, 'places' | 'remote'>, titles: string[], broad: (place: string) => boolean): Ask[] {
  const countries = rules.places.filter(p => broad(p) && !/remote|anywhere|worldwide/i.test(p)).map(p => (COUNTRY.test(fold(p)) ? 'United States' : p))
  const towns = rules.remote === 'only' ? [] : rules.places.filter(p => !broad(p)), far = rules.remote === 'only' || towns.length > 0
  const where = [...towns.map(location => ({ location })), ...[...new Set(countries)].map(location => ({ location, ...(far ? { workplace: ['remote'] as ['remote'] } : {}) }))]
  return where.flatMap(w => titles.filter(t => fold(t)).slice(0, TITLES).map(query => ({ query, ...w }))).slice(0, MOST)
}

const unmarked = (t: string): string => t.replace(/\\([^\w\s])/g, '$1').replace(/\*\*|__/g, '').replace(/(^|\s)_(?=\S)|(?<=\S)_(?=\s|$)/g, '$1').replace(/^#+\s*/gm, '').replace(/^[-*]\s+/gm, '- ').trim()
type Job = { title: string, url: string, company?: { name?: string }, location?: string, workplace?: string, description?: string, requirements?: string, benefits?: string }
export function fromWorkable(jobs: Job[], town: string | null): Listing[] {
  const state = town ? stateOf(town) : null
  return jobs.filter(j => j.company?.name && URL.canParse(j.url)).map((j) => {
    const text = [j.description, j.requirements, j.benefits].filter((t): t is string => Boolean(t)).map(unmarked).join('\n\n') || null, place = j.location ?? ''
    return { key: postingKey(j.url), company: j.company!.name!.trim(), role: j.title.trim(), url: j.url, place, remote: j.workplace === 'remote', posted: null, pay: text ? readPay(text) : null, text, ...(state && statesIn(place).has(state) ? { near: true } : {}) }
  })
}

export type Everyone = { list: Listing[], asked: number, trouble: string | null }
export async function searchWorkable(get: Fetch, list: Ask[], days: number, further: boolean, stop: number): Promise<Everyone> {
  const found = new Map<string, Listing>(), client = new Client({ name: NAME, version: '1' }), left = (): { timeout: number } => ({ timeout: Math.max(1, Math.min(20_000, stop - Date.now())) })
  let asked = 0
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(DOOR), { fetch: (url, init) => get(String(url), init), requestInit: { headers: { 'user-agent': AGENT } }, reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1, maxReconnectionDelay: 1, reconnectionDelayGrowFactor: 1 } }), left())
    const queue = list.map(ask => ({ ask, within: days }))
    for (const { ask, within } of queue) {
      if (Date.now() >= stop) break
      const r = await client.callTool({ name: 'search_jobs', arguments: { ...ask, day_range: within } }, undefined, left()), said = r.content as { text?: string }[] | undefined
      if (r.isError) throw new Error(said?.[0]?.text?.slice(0, 120) ?? 'it refused')
      const jobs = ((r.structuredContent ?? JSON.parse(said?.[0]?.text ?? '{}')) as { jobs?: Job[] }).jobs
      if (!jobs) throw new Error('its answer has changed')
      asked++
      if (further && within === days && jobs.length < FEW) queue.push({ ask, within: YEAR })
      for (const l of fromWorkable(jobs, ask.workplace ? null : ask.location)) if (!found.has(l.key)) found.set(l.key, within > days ? { ...l, aged: true } : l)
    }
    return { list: [...found.values()], asked, trouble: null }
  }
  catch (e) { return { list: [...found.values()], asked, trouble: troubleIn(e as Error & { code?: number }) } }
  finally { await client.close().catch(() => {}) }
}
const troubleIn = (e: Error & { code?: number }): string => (e.code === 429 ? 'it asked for a pause' : e.code === -32001 ? 'no answer' : e.code && e.code >= 400 ? `it answered ${e.code}` : e.message)
