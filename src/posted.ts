import { type Hunt, Refusal } from './hunt.ts'
import { fold } from './text.ts'

export type Posted = { name: string, url: string | null, at: string | null, behind: boolean }
type Kept = Omit<Posted, 'behind'>
const KEY = 'posted', NONE = 'not_posted', MOST = 30
/** Sites and staffing firms that keep what someone applied with, where recruiters search it later. `firm` is the employer named on the job itself. */
const KEEPERS: { name: string, host: string, says: string[], firm?: true }[] = [
  { name: 'LinkedIn', host: 'linkedin.com', says: ['linkedin'] }, { name: 'Indeed', host: 'indeed.com', says: ['indeed'] }, { name: 'Dice', host: 'dice.com', says: ['dice', 'dice com'] },
  { name: 'ZipRecruiter', host: 'ziprecruiter.com', says: ['ziprecruiter', 'zip recruiter'] }, { name: 'Monster', host: 'monster.com', says: ['monster', 'monster com'] }, { name: 'CareerBuilder', host: 'careerbuilder.com', says: ['careerbuilder', 'career builder'] },
  { name: 'Wellfound', host: 'wellfound.com', says: ['wellfound', 'angellist'] }, { name: 'Y Combinator', host: 'workatastartup.com', says: ['work at a startup', 'yc work at a startup', 'y combinator'] }, { name: 'Built In', host: 'builtin.com', says: ['built in', 'builtin'] },
  { name: 'Gun.io', host: 'gun.io', says: ['gun io'] }, { name: 'Arc', host: 'arc.dev', says: ['arc dev'] }, { name: 'Toptal', host: 'toptal.com', says: ['toptal'] }, { name: 'Turing', host: 'turing.com', says: ['turing'] }, { name: 'Braintrust', host: 'usebraintrust.com', says: ['braintrust'] },
  { name: 'Upwork', host: 'upwork.com', says: ['upwork'] }, { name: 'USAJOBS', host: 'usajobs.gov', says: ['usajobs', 'usa jobs'] }, { name: 'Handshake', host: 'joinhandshake.com', says: ['handshake'] }, { name: 'Snagajob', host: 'snagajob.com', says: ['snagajob'] }, { name: 'Vivian', host: 'vivian.com', says: ['vivian', 'vivian health'] },
  { name: 'Insight Global', host: 'insightglobal.com', says: ['insight global'], firm: true }, { name: 'Kforce', host: 'kforce.com', says: ['kforce'], firm: true }, { name: 'Robert Half', host: 'roberthalf.com', says: ['robert half'], firm: true }, { name: 'TEKsystems', host: 'teksystems.com', says: ['teksystems'], firm: true },
  { name: 'Apex Systems', host: 'apexsystems.com', says: ['apex systems', 'everforth apex'], firm: true }, { name: 'Randstad', host: 'randstadusa.com', says: ['randstad'], firm: true }, { name: 'Adecco', host: 'adecco.com', says: ['adecco'], firm: true }, { name: 'Aerotek', host: 'aerotek.com', says: ['aerotek'], firm: true },
  { name: 'Manpower', host: 'manpower.com', says: ['manpower'], firm: true }, { name: 'Kelly', host: 'kellyservices.com', says: ['kelly services'], firm: true }, { name: 'Motion Recruitment', host: 'motionrecruitment.com', says: ['motion recruitment'], firm: true }, { name: 'Aya Healthcare', host: 'ayahealthcare.com', says: ['aya healthcare'], firm: true },
]
const kept = (hunt: Hunt): Kept[] => JSON.parse(hunt.setting(KEY) ?? '[]') as Kept[]

export function posted(hunt: Hunt): Posted[] {
  const changed = hunt.resume()?.at ?? ''
  return kept(hunt).map(p => ({ ...p, behind: p.at === null || p.at < changed })).sort((a, b) => Number(b.behind) - Number(a.behind) || a.name.localeCompare(b.name))
}
const none = (hunt: Hunt): string[] => JSON.parse(hunt.setting(NONE) ?? '[]') as string[]
/** Where they applied, what it keeps, and how often: the ones nobody has said anything about yet. */
export function unseen(hunt: Hunt): { name: string, sent: number }[] {
  const known = new Set([...kept(hunt).map(p => fold(p.name)), ...none(hunt)]), sent = hunt.appliedThrough()
  return KEEPERS.filter(k => !known.has(fold(k.name))).map(k => ({ name: k.name, sent: sent.filter(j => {
    const host = j.url && URL.canParse(j.url) ? new URL(j.url).hostname : ''
    return host === k.host || host.endsWith(`.${k.host}`) || k.says.includes(fold(j.source ?? '')) || (k.firm === true && host === '' && k.says.includes(fold(j.company)))
  }).length })).filter(x => x.sent > 0).sort((a, b) => b.sent - a.sent)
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
  hunt.set(KEY, JSON.stringify([...all.values()])); hunt.set(NONE, JSON.stringify(none(hunt).filter(n => !places.some(p => fold(p.name) === n))))
  return posted(hunt)
}
export function noLongerPosted(hunt: Hunt, name: string): boolean {
  const rest = kept(hunt).filter(p => fold(p.name) !== fold(name)), gone = rest.length < kept(hunt).length
  hunt.set(KEY, JSON.stringify(rest)); hunt.set(NONE, JSON.stringify([...new Set([...none(hunt), fold(name)])]))
  return gone
}
