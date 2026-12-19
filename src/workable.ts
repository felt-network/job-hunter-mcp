import type { Fetch, Listing } from './boards.ts'
import type { Rules } from './rules.ts'
import { robotsOf, words } from './site.ts'
import { stateOf, statesIn } from './states.ts'
import { fold, plain, postingKey, readPay } from './text.ts'

const HOST = 'jobs.workable.com', TITLES = 6, MOST = 12
const slug = (t: string): string => fold(t).replace(/ /g, '-')
const COUNTRY = /^(us|usa|u s|u s a|united states|united states of america)$/

export function searchPages(rules: Pick<Rules, 'places' | 'remote'>, titles: string[], broad: (place: string) => boolean): string[] {
  const named = rules.places.filter(p => broad(p) && !/remote|anywhere|worldwide/i.test(p)), country = (p: string) => (COUNTRY.test(fold(p)) ? 'united-states-of-america' : slug(p))
  const towns = rules.remote === 'only' ? [] : rules.places.filter(p => !broad(p)).map(slug), far = [...new Set(named.map(country))]
  const at = (title: string) => [...towns.map(t => `${t}/${slug(title)}-jobs`), ...far.map(c => `${c}/${rules.remote === 'only' || towns.length ? 'remote-' : ''}${slug(title)}-jobs`)]
  const each = titles.slice(0, TITLES).filter(t => slug(t)).map(at), longest = Math.max(0, ...each.map(e => e.length))
  return [...new Set([...Array(longest).keys()].flatMap(i => each.flatMap(e => e[i] ?? [])))].slice(0, MOST).map(p => `https://${HOST}/search/${p}`)
}

export function fromSearchPage(html: string): Listing[] {
  const at = /initialState:\s*/.exec(html)
  if (!at) throw new Error('its page has changed')
  const from = html.slice(at.index + at[0].length), jobs = (JSON.parse(from.slice(0, endOf(from))) as any)['api/v1/jobs']?.data?.jobs as any[] | undefined
  if (!jobs) throw new Error('its page has changed')
  return jobs.filter(j => j.state === 'published' && j.company?.title && URL.canParse(j.url)).map((j): Listing => {
    const text = [j.description, j.requirementsSection, j.benefitsSection].filter(Boolean).map((h: string) => plain(h)).join('\n\n') || null, at = (j.locations ?? []).filter((l: string) => l !== 'TELECOMMUTE') as string[]
    return { key: postingKey(j.url), company: j.company.title.trim(), role: j.title.trim(), url: j.url, place: at.join(' / '), remote: j.workplace === 'remote', posted: j.created ?? null, pay: text ? readPay(text) : null, text }
  })
}
function endOf(t: string): number {
  let deep = 0, quoted = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false }
    else if (c === '"') quoted = true
    else if (c === '{' || c === '[') deep++
    else if ((c === '}' || c === ']') && --deep === 0) return i + 1
  }
  throw new Error('its page has changed')
}

export type Everyone = { list: Listing[], asked: number, trouble: string | null }
export async function searchWorkable(get: Fetch, pages: string[], towns: string[], stop: number): Promise<Everyone> {
  const list: Listing[] = [], seen = new Set<string>()
  let asked = 0
  try {
    const robots = pages.length ? await robotsOf(get, HOST) : null
    for (const url of pages) {
      if (Date.now() >= stop) break
      if (!robots!.may(url)) throw new Error('it asks programs to stay out')
      const { status, text } = await words(get, url)
      if (status === 404) continue
      if (status >= 400) throw new Error(status === 429 ? 'it asked for a pause' : `answered ${status}`)
      asked++
      const town = towns.find(t => url.includes(`/search/${slug(t)}/`)), state = town ? stateOf(town) : null
      for (const l of fromSearchPage(text).map(l => (state && statesIn(l.place).has(state) ? { ...l, near: true } : l))) if (!seen.has(l.key)) { seen.add(l.key); list.push(l) }
    }
    return { list, asked, trouble: null }
  }
  catch (e) { return { list, asked, trouble: (e as Error).name === 'TimeoutError' ? 'no answer' : (e as Error).message } }
}
