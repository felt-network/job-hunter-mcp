import { boards, fits, type Listing, readBoard } from './boards.ts'
import type { Fetch } from './boards.ts'
import type { Hunt } from './hunt.ts'
import { type Ats, companyKey, fold, likeness, postingOf } from './text.ts'

const WHERE: Record<Ats, (board: string) => string> = { ashby: b => `https://jobs.ashbyhq.com/${b}`, greenhouse: b => `https://job-boards.greenhouse.io/${b}`, workable: b => `https://apply.workable.com/${b}/`, lever: b => `https://jobs.lever.co/${b}` }
const ASKED: Ats[] = ['ashby', 'greenhouse', 'workable'], CLOSE = 0.6

/** A link to a list of other companies' jobs, not to the employer's own page. */
export function secondHand(url: string, company: string): boolean {
  if (postingOf(url) || !URL.canParse(url)) return false
  const key = companyKey(company)
  return key !== '' && !new URL(url).hostname.replace(/[^a-z0-9]/g, '').includes(key)
}

const LEGAL = /\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|pbc)\b/g
const named = (company: string) => fold(company).replace(LEGAL, ' ').replace(/ /g, '')

type Found = { ats: Ats, board: string, jobs: Listing[], sure: boolean }
async function theirBoard(hunt: Hunt, get: Fetch, company: string): Promise<Found | null> {
  const key = companyKey(company), known = boards(hunt).filter(b => b.ats !== 'site' && b.company !== null && companyKey(b.company) === key) as { ats: Ats, board: string, company: string }[]
  const names = [...new Set([fold(company).replace(/ /g, ''), fold(company).replace(/ /g, '-'), key])], tries = known.length ? known : ASKED.flatMap(ats => names.map(board => ({ ats, board, company: null })))
  const all = await Promise.all(tries.map(async ({ ats, board, company: listed }): Promise<Found | null> => {
    const jobs = await readBoard(get, ats, board).catch(() => null)
    const says = jobs?.filter(l => l.text !== null && ` ${l.text.replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${company.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `)).length ?? 0
    return jobs?.length ? { ats, board, jobs, sure: (listed !== null && named(listed) === named(company)) || says * 2 > jobs.length || (ats !== 'ashby' && named(jobs[0]!.company) === named(company)) } : null
  }))
  const got = all.filter(f => f !== null)
  return got.find(f => f.sure) ?? got[0] ?? null
}

export type Own = { kind: 'same' | 'elsewhere' | 'missing', sure: boolean, say: string, job: Listing | null }
const SAME_COMPANY = 'Check that it\'s the same company: its website, or what it says it does, must match the listing. If you can\'t tell, treat it as not found.'
/** What the employer's own board says about a job found on someone else's list. */
export async function onTheirOwn(hunt: Hunt, get: Fetch, j: { company: string, role: string, url: string | null }): Promise<Own | null> {
  if (j.url === null || !secondHand(j.url, j.company)) return null
  const f = await theirBoard(hunt, get, j.company)
  if (f === null) return null
  const bare = (t: string) => fold(t.replace(/\(.*?\)/g, ' ')), exact = f.jobs.filter(l => fold(l.role) === fold(j.role)), same = exact.length ? exact : f.jobs.filter(l => bare(l.role) === bare(j.role)), away = (l: Listing): boolean => { const r = fits(hunt, l, { titles: [] }); return !r.ok && r.why === 'place' }
  const { sure } = f, check = sure ? '' : ` ${SAME_COMPANY}`, whose = sure ? 'Their own page' : 'A job board with their name', job = same.find(l => !away(l)) ?? same[0]
  if (job && !away(job)) return { kind: 'same', sure, job, say: `${whose} has it too, as ${job.role}${job.place ? `, ${job.place}` : ''}: ${job.url}${check} Apply there, once. It's the employer's own copy, so use its title and place in what you write. Never apply in both places: it's one job.` }
  if (job) return { kind: 'elsewhere', sure, job, say: `${whose.toUpperCase()} SAYS ANOTHER PLACE: ${same.map(l => l.place).filter(Boolean).join('; ')}. ${job.url}${check} Go by that one, before you write anything. If that place rules them out, log_event skipped, quoting it. If you can't tell, ask_person with both places.` }
  const close = f.jobs.map(l => ({ l, n: likeness(l.role, j.role) })).filter(x => x.n >= CLOSE).sort((a, b) => b.n - a.n).slice(0, 3).map(x => `${x.l.role}, ${x.l.place || 'no place given'}, ${x.l.url}`), many = f.jobs.length
  return { kind: 'missing', sure, job: null, say: `NOT ON ${whose.toUpperCase()}. ${WHERE[f.ats](f.board)} has ${many} open ${many === 1 ? 'job' : 'jobs'}, and none is called "${j.role}", so it may be filled, or listed under another name.${check} If the list you found it on still takes applications, you may apply there.${close.length ? ` The jobs below are different jobs: don't apply to one instead. Save any that fits as a new job and judge it like any other.\n  - ${close.join('\n  - ')}` : ''}` }
}
