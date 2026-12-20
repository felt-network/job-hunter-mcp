import { type Hunt, Refusal } from './hunt.ts'
import { fold } from './text.ts'

export type Posted = { name: string, url: string | null, at: string | null, behind: boolean }
type Kept = Omit<Posted, 'behind'>
const KEY = 'posted', MOST = 30
const kept = (hunt: Hunt): Kept[] => JSON.parse(hunt.setting(KEY) ?? '[]') as Kept[]

export function posted(hunt: Hunt): Posted[] {
  const changed = hunt.resume()?.at ?? ''
  return kept(hunt).map(p => ({ ...p, behind: p.at === null || p.at < changed })).sort((a, b) => Number(b.behind) - Number(a.behind) || a.name.localeCompare(b.name))
}
export const behind = (hunt: Hunt): Posted[] => posted(hunt).filter(p => p.behind)
export function broughtUpToDate(hunt: Hunt, places: { name: string, url?: string | undefined, old?: boolean | undefined }[]): Posted[] {
  const all = new Map(kept(hunt).map(p => [fold(p.name), p])), at = hunt.now().toISOString()
  for (const { name, url, old } of places) {
    const called = name.trim().slice(0, 60), was = all.get(fold(called))
    if (!fold(called)) throw new Refusal('Say which site it is on.')
    if (url && !/^https?:\/\//i.test(url)) throw new Refusal(`"${url}" is not a web address.`, 'It starts with https://')
    all.set(fold(called), { name: was?.name ?? called, url: url ?? was?.url ?? null, at: old ? null : at })
  }
  if (all.size > MOST) throw new Refusal(`${MOST} places is the most it keeps.`)
  hunt.set(KEY, JSON.stringify([...all.values()]))
  return posted(hunt)
}
export function noLongerPosted(hunt: Hunt, name: string): boolean {
  const rest = kept(hunt).filter(p => fold(p.name) !== fold(name)), gone = rest.length < kept(hunt).length
  hunt.set(KEY, JSON.stringify(rest))
  return gone
}
