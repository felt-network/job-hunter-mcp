import type { Hunt } from './hunt.ts'
import { landOf, US } from './land.ts'
import { fold } from './text.ts'

export type Corner = { site: string, url: string, why: string, opened_at: string | null, theirs: boolean }
type Known = { site: string, url: string, why: string, us?: true, bars_programs?: true } & ({ skill: RegExp } | { work: RegExp })

const KNOWN: Known[] = [
  { site: 'Rails Job Board', url: 'https://jobs.rubyonrails.org/', why: 'Ruby on Rails', skill: /\bruby on rails\b|\brails\b/g },
  { site: 'Elixir Jobs', url: 'https://elixirjobs.net/', why: 'Elixir', skill: /\belixir\b/g },
  { site: 'Python Job Board', url: 'https://www.python.org/jobs/', why: 'Python', skill: /\bpython\b/g },
  { site: 'DjangoJobs', url: 'https://djangojobs.net/jobs', why: 'Django', skill: /\bdjango\b/g },
  { site: 'LaraJobs', url: 'https://larajobs.com/', why: 'Laravel', skill: /\blaravel\b/g },
  { site: 'VueJobs', url: 'https://vuejobs.com/', why: 'Vue', skill: /\bvue( ?js)?\b/g },
  { site: 'Golangprojects', url: 'https://www.golangprojects.com/', why: 'Go', skill: /\bgolang\b/g },
  { site: 'Clojure Job Board', url: 'https://clojurejobboard.com/', why: 'Clojure', skill: /\bclojure(script)?\b/g },
  { site: 'WordPress Jobs', url: 'https://jobs.wordpress.net/', why: 'WordPress', skill: /\bwordpress\b/g },
  { site: 'A11yJobs', url: 'https://www.a11yjobs.com/', why: 'accessibility', skill: /\baccessibility\b|\ba11y\b|\bwcag\b|\bsection 508\b|\bscreen readers?\b/g },
  { site: 'EdTechJobs', url: 'https://edtechjobs.io/', why: 'education technology', bars_programs: true, skill: /\bed ?tech\b|\be learning\b|\blearning management\b|\binstructional design(er)?\b/g },
  { site: 'Dribbble', url: 'https://dribbble.com/jobs', why: 'design', work: /\b(product|graphic|visual|brand|ui|ux|web|motion) designer\b|\bart director\b|\billustrator\b/ },
  { site: 'Hitmarker', url: 'https://hitmarker.net/jobs', why: 'games', work: /\bgame(s|play)?\b|\besports\b/ },
  { site: 'Idealist', url: 'https://www.idealist.org/en/jobs', why: 'charities', work: /\bnon ?profit\b|\bfund ?rais(er|ing)\b|\bcharity\b|\bcase (manager|worker)\b|\bcommunity (organi[sz]er|outreach)\b|\bgrant (writer|manager)\b|\bvolunteer (coordinator|manager)\b|\bsocial worker\b/ },
  { site: 'HigherEdJobs', url: 'https://www.higheredjobs.com/', why: 'colleges', us: true, work: /\bprofessor\b|\blecturer\b|\badjunct\b|\bregistrar\b|\badmissions\b|\bacademic advis[eo]r\b|\bfinancial aid\b/ },
  { site: 'SchoolSpring', url: 'https://www.schoolspring.com/', why: 'schools', us: true, work: /\bteacher\b|\bteaching assistant\b|\bparaprofessional\b|\bparaeducator\b|\bschool (counselor|nurse|secretary|principal|psychologist|bus driver)\b|\bassistant principal\b/ },
  { site: 'Vivian', url: 'https://www.vivian.com/', why: 'nursing and allied health', us: true, work: /\bnurse\b|\b(rn|lpn|lvn|cna)\b|\b(physical|occupational|respiratory|speech) therapist\b|\bsurgical tech(nologist|nician)?\b|\bsonographer\b|\bradiolog(y|ic) tech/ },
  { site: 'Poached', url: 'https://poachedjobs.com/', why: 'restaurants and bars', us: true, work: /\bcook\b|\bchef\b|\bbarista\b|\bbartender\b|\bserver\b|\bwait(er|ress|staff)\b|\bdishwasher\b|\brestaurant manager\b|\bbaker\b|\bsommelier\b/ },
  { site: 'Culinary Agents', url: 'https://culinaryagents.com/', why: 'restaurants and hotels', us: true, work: /\bcook\b|\bchef\b|\bbartender\b|\bsommelier\b|\brestaurant manager\b|\bpastry\b|\bmaitre d\b|\bbanquet\b/ },
  { site: 'JournalismJobs', url: 'https://www.journalismjobs.com/', why: 'news', work: /\breporter\b|\bjournalist\b|\bcopy editor\b|\bnews(room)? (editor|producer|director)\b|\bmanaging editor\b|\bcorrespondent\b/ },
  { site: 'Mediabistro', url: 'https://www.mediabistro.com/', why: 'media and writing', work: /\bcopywriter\b|\bcontent (writer|editor|strategist)\b|\b(managing|social media|video) editor\b|\bsocial media manager\b|\bpublicist\b/ },
  { site: 'Playbill', url: 'https://playbill.com/jobs', why: 'theater', work: /\bactor\b|\bactress\b|\bstage (manager|hand)\b|\bstagehand\b|\btheat(er|re)\b|\bchoreographer\b|\bcostume\b|\blighting designer\b/ },
  { site: 'AAM JobHQ', url: 'https://aam-us-jobs.careerwebsite.com/', why: 'museums', us: true, work: /\bmuseum\b|\bcurator\b|\bexhibit(ion)?s?\b|\bcollections manager\b/ },
  { site: 'ALA JobLIST', url: 'https://joblist.ala.org/', why: 'libraries', us: true, work: /\blibrarian\b|\blibrary\b|\barchivist\b/ },
  { site: 'Good Food Jobs', url: 'https://www.goodfoodjobs.com/', why: 'farms and food makers', us: true, work: /\bfarm(er|hand| manager| worker)?\b|\bbutcher\b|\bcheese ?maker\b|\bfood (systems|producer|justice)\b|\bgrower\b|\bbaker\b/ },
  { site: 'CoolWorks', url: 'https://www.coolworks.com/', why: 'parks, resorts and seasonal work', us: true, work: /\bseasonal\b|\bpark ranger\b|\bski instructor\b|\bcamp (counselor|director)\b|\braft(ing)? guide\b|\bwrangler\b|\bresort\b/ },
  { site: 'Science Careers', url: 'https://jobs.sciencecareers.org/', why: 'science', work: /\bscientist\b|\bpostdoc(toral)?\b|\b(bio)?chemist\b|\b(micro|molecular )?biologist\b|\bresearch associate\b|\blab(oratory)? (technician|manager|assistant)\b/ },
  { site: 'JSfirm', url: 'https://www.jsfirm.com/', why: 'aviation', work: /\baviation\b|\baircraft\b|\bavionics\b|\bpilot\b|\bflight (attendant|instructor|dispatcher)\b|\ba and p mechanic\b/ },
  { site: 'SHRM HR Jobs', url: 'https://jobs.shrm.org/', why: 'human resources', us: true, work: /\bhuman resources\b|\bhr (manager|generalist|director|coordinator|business partner|specialist|assistant)\b|\brecruiter\b|\btalent acquisition\b/ },
  { site: 'Rigzone', url: 'https://www.rigzone.com/oil/jobs/', why: 'oil and gas', work: /\b(oil|gas) (field|rig|well)\b|\boilfield\b|\bpetroleum\b|\bdrilling\b|\broustabout\b|\bpipeline\b/ },
  { site: 'eFinancialCareers', url: 'https://www.efinancialcareers.com/', why: 'banking and finance', work: /\bfinancial analyst\b|\binvestment\b|\bportfolio manager\b|\btrader\b|\bunderwriter\b|\bquant(itative)?\b|\brisk (analyst|manager)\b|\bequity research\b/ },
]
const WEEK = 7, KEY = 'corners', NOT_FOR_THEM = 'corners_off', IN_A_TITLE = 5
const off = (hunt: Hunt): string[] => JSON.parse(hunt.setting(NOT_FOR_THEM) ?? '[]') as string[]
const stored = (hunt: Hunt): Record<string, string> => JSON.parse(hunt.setting(KEY) ?? '{}') as Record<string, string>

export function corners(hunt: Hunt): Corner[] {
  const rules = hunt.rules(), here = landOf(rules) === US, titles = rules.titles.map(fold), resume = fold(hunt.resume()?.text ?? ''), marked = stored(hunt), no = new Set(off(hunt))
  const found = new Map((hunt.db.prepare('select source, max(added_at) as at from jobs where source is not null group by source').all() as { source: string, at: string }[]).map(r => [fold(r.source), r.at]))
  const said = (k: Known): number => { const inTitles = titles.filter(t => t.search('skill' in k ? k.skill : k.work) >= 0).length * IN_A_TITLE; return 'skill' in k ? inTitles + (resume.match(k.skill)?.length ?? 0) : inTitles }
  return KNOWN.filter(k => (here || !k.us) && !no.has(k.site)).map(k => ({ k, n: said(k), opened_at: [marked[k.site], found.get(fold(k.site))].filter(x => x !== undefined).sort().at(-1) ?? null }))
    .filter(x => x.n > 0).sort((a, b) => (a.opened_at ?? '').localeCompare(b.opened_at ?? '') || b.n - a.n)
    .map(({ k, opened_at }) => ({ site: k.site, url: k.url, why: k.why, opened_at, theirs: k.bars_programs === true }))
}
export const cornersDue = (hunt: Hunt): Corner[] => { const before = new Date(hunt.now().getTime() - WEEK * 86_400_000).toISOString(); return corners(hunt).filter(c => c.opened_at === null || c.opened_at < before) }
export function keepCorner(hunt: Hunt, site: string, keep: boolean): string | null {
  const k = KNOWN.find(x => fold(x.site) === fold(site))
  if (!k) return null
  hunt.set(NOT_FOR_THEM, JSON.stringify([...off(hunt).filter(s => s !== k.site), ...(keep ? [] : [k.site])]))
  return k.site
}
export function openedCorner(hunt: Hunt, site: string): string | null {
  const k = KNOWN.find(x => fold(x.site) === fold(site))
  if (!k) return null
  hunt.set(KEY, JSON.stringify({ ...stored(hunt), [k.site]: hunt.now().toISOString() }))
  return k.site
}
