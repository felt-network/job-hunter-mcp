import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { addBoards, boards, dropMoved, pages, readPosting, scan } from '../src/boards.ts'
import { openDb } from '../src/db.ts'
import { Hunt } from '../src/hunt.ts'
import { asWritten, fromPage, namesThem, readRobots, siteHost, siteLinks } from '../src/site.ts'

const NOW = new Date('2026-03-02T12:00:00Z')
const markup = (title: string, city: string, more: object = {}) => `<html><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'JobPosting', title, description: '<p>Run the floor.</p><ul><li>3 years as a manager</li></ul>', datePosted: '2026-02-20', hiringOrganization: { '@type': 'Organization', name: 'BIGDINER INC' }, jobLocation: { '@type': 'Place', address: { addressLocality: city, addressRegion: 'FL', addressCountry: 'US' } }, ...more })}</script></html>`
const map = (...urls: string[]) => `<urlset>${urls.map(u => `<url><loc>${u}</loc></url>`).join('')}</urlset>`
function site(files: Record<string, string | number>) {
  const asked: string[] = []
  const get = async (u: string | URL | Request) => { const url = String(u); if (!url.startsWith('https://jobs.workable.com/')) asked.push(url); const f = files[url]; return f === undefined ? new Response('', { status: 404 }) : typeof f === 'number' ? new Response('', { status: f }) : new Response(f) }
  return { get: get as typeof fetch, asked }
}
const hunter = (rules: object = {}) => { const h = new Hunt(openDb(':memory:'), () => NOW); h.setRules({ titles: ['General Manager'], places: ['Tampa, FL'], ...rules }); return h }
const AT = 'https://jobs.bigdiner.com'

test('robots.txt: the longest rule wins, rules for us beat rules for everyone, and a star matches anything', () => {
  const all = readRobots('User-agent: *\nDisallow: /search-jobs/\nDisallow: */apply\nAllow: /search-jobs/open$\nSitemap: https://x.com/s.xml')
  assert.deepEqual([all.may('https://x.com/job/1'), all.may('https://x.com/search-jobs/a'), all.may('https://x.com/search-jobs/open'), all.may('https://x.com/us/job/1/apply')], [true, false, true, false])
  assert.deepEqual(all.maps, ['https://x.com/s.xml'])
  assert.equal(readRobots('User-agent: *\nDisallow:\n\nUser-agent: job-hunter-mcp\nDisallow: /').may('https://x.com/job/1'), false)
  assert.equal(readRobots('User-agent: *\nCrawl-delay: 10\nDisallow: /calc/\nUser-agent: *\nDisallow: /wp-admin/').delay, 10)
  assert.equal(readRobots('User-agent: OtherBot\nDisallow: /').may('https://x.com/job/1'), true)
})

test('job sites that don\'t want programs, and addresses inside a home or office, are never opened', () => {
  for (const u of ['https://acme.wd5.myworkdayjobs.com/Careers', 'https://jobs.smartrecruiters.com/Acme', 'https://www.linkedin.com/jobs/view/1', 'https://www.indeed.com/viewjob?jk=1', 'http://jobs.acme.com', 'https://127.0.0.1/job/1', 'https://printer.local/job/1', 'https://localhost/job/1']) assert.equal(siteHost(u), null, u)
  assert.equal(siteHost('https://careers.acme.com/search'), 'careers.acme.com')
})

test('a careers page whose site lists its jobs for search engines is read like any other board', async () => {
  const hunt = hunter(), near = `${AT}/job/tampa/general-manager/282/1001`, far = `${AT}/job/boise/general-manager/282/1002`, cook = `${AT}/job/tampa/line-cook/282/1003`
  const { get, asked } = site({ [`${AT}/robots.txt`]: `User-agent: *\nDisallow: /search-jobs/\nSitemap: ${AT}/sitemap.xml`, [`${AT}/sitemap.xml`]: map(AT, `${AT}/category/kitchen/3`, near, far, cook), [near]: markup('General Manager', 'Tampa'), [far]: markup('General Manager', 'Boise'), [cook]: markup('Line Cook', 'Tampa') })
  const r = await addBoards(hunt, [`Big Diner ${AT}/search-jobs/x`], get)
  assert.deepEqual([r.added, r.by_hand, boards(hunt).map(b => `${b.ats}/${b.board}`), pages(hunt).length], [['Big Diner (site/jobs.bigdiner.com, 3 open jobs)'], [], ['site/jobs.bigdiner.com'], 0])
  const before = asked.length, s = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual(s.found.map(f => [f.company, f.role, f.place, f.posted?.slice(0, 10)]), [['Big Diner', 'General Manager', 'Tampa, FL', '2026-02-20']])
  assert.equal(s.open, 3)
  assert.deepEqual(asked.slice(before), [near], 'the far one and the cook are never opened')
  const again = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual([again.still.length, asked.length], [1, before + 1], 'a page is read once')
})

test('a site whose links don\'t say where a job is gets its pages read, and only the near ones are shown', async () => {
  const hunt = hunter(), links = ['Tampa', 'Reno', 'Boise'].map((c, i) => [`${AT}/us/en/job/R${100 + i}/General-Manager`, markup('General Manager', c)] as const)
  const { get } = site({ [`${AT}/sitemap.xml`]: `<sitemapindex><sitemap><loc>${AT}/jobs1.xml</loc></sitemap><sitemap><loc>${AT}/post-sitemap.xml</loc></sitemap></sitemapindex>`, [`${AT}/jobs1.xml`]: map(...links.map(l => l[0])), ...Object.fromEntries(links) })
  await addBoards(hunt, [`Big Diner ${AT}/`], get)
  const s = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual([s.found.map(f => f.place), s.left_out.place, s.later], [['Tampa, FL'], 2, []])
})

test('a big employer is found by its name alone, and a name nobody answers to is said so', async () => {
  const hunt = hunter(), job = `${AT}/job/tampa/general-manager/282/1001`, { get } = site({ [`${AT}/sitemap.xml`]: map(job), [job]: markup('General Manager', 'Tampa') })
  const r = await addBoards(hunt, ['Big Diner', 'Nowhere Inc'], get)
  assert.deepEqual([r.added, r.missing.length], [['Big Diner (site/jobs.bigdiner.com, 1 open job)'], 1])
})

test('near titles at an employer\'s own site are named, only the near ones when its links give the town', async () => {
  const hunt = hunter({ titles: ['Forklift Operator'] }), near = async (host: string, urls: string[], sample: string) => { const { get } = site({ [`https://${host}/sitemap.xml`]: map(...urls), [urls[0]!]: sample }); await addBoards(hunt, [`${host} https://${host}/`], get); const s = await scan(hunt, { limit: 10 }, get); return s.near.map(n => [n.title, n.jobs, n.at]) }
  assert.deepEqual(await near('jobs.towns.com', ['tampa-fl/warehouse-forklift', 'reno-nv/forklift-mechanic'].map((p, i) => `https://jobs.towns.com/job/${p}/${1000 + i}/`), markup('Warehouse Forklift', 'Tampa')), [['warehouse forklift', 1, ['jobs.towns.com']]])
  assert.deepEqual(await near('jobs.plain.com', ['GENER01/General-Warehouse-Forklift', 'GENER02/Forklift-General-Warehouse'].map(p => `https://jobs.plain.com/us/en/job/${p}`), markup('General Warehouse Forklift', 'Reno')), [['general warehouse forklift', 2, ['jobs.plain.com, town not given']]])
})

test('a site that shuts programs out, or has no readable postings, stays on the list to look at by hand', async () => {
  const hunt = hunter(), job = `${AT}/job/general-manager/1001`
  const shut: Record<string, string | number>[] = [{ [`${AT}/robots.txt`]: 403 }, { [`${AT}/robots.txt`]: 'User-agent: *\nDisallow: /job/', [`${AT}/sitemap.xml`]: map(job), [job]: markup('General Manager', 'Tampa') }, { [`${AT}/sitemap.xml`]: map(job), [job]: '<html>no markup</html>' }]
  for (const files of shut) assert.equal((await addBoards(hunt, [`Big Diner ${AT}/`], site(files).get)).by_hand.length, 1)
  assert.deepEqual([boards(hunt).length, pages(hunt).length], [0, 1])
})

test('a link to a job site\'s page about one employer is filed under that employer, not the job site. 2026-12-22: Castari\'s YC job link went on the person\'s list as "Ycombinator"', async () => {
  const hunt = hunter(), { get } = site({})
  const r = await addBoards(hunt, ['https://www.ycombinator.com/companies/castari/jobs/stDvyPq-founding-engineer', 'https://wellfound.com/company/pave-ai/jobs/4601025-founding-engineer', 'https://www.linkedin.com/company/three-pillars-recruiting/jobs/'], get)
  assert.deepEqual(pages(hunt).map(p => p.company).sort(), ['Castari', 'Pave Ai', 'Three Pillars Recruiting'])
  assert.equal(r.by_hand.filter(l => /^(Ycombinator|Wellfound|Linkedin),/.test(l)).length, 0)
})

test('a posting\'s own markup gives its pay, whether it is remote, and whether it has ended', () => {
  const hour = fromPage(markup('Cook', 'Tampa', { baseSalary: { '@type': 'MonetaryAmount', currency: 'USD', value: { minValue: 18, maxValue: 22, unitText: 'HOUR' } } }), `${AT}/job/1`, NOW)!
  assert.deepEqual(hour.pay, { min: 18, max: 22, currency: 'USD', per: 'hour' })
  assert.match(hour.text!, /- 3 years as a manager/)
  assert.equal(fromPage(markup('Cook', 'Tampa', { jobLocationType: 'TELECOMMUTE' }), `${AT}/job/1`, NOW)!.remote, true)
  assert.equal(fromPage(markup('Cook', 'Tampa', { validThrough: '2026-02-28' }), `${AT}/job/1`, NOW), null)
})

test('a job that says remote only in its title, or work at home as its place, counts as remote', async () => {
  const hunt = hunter({ titles: ['Deployed Engineer'], places: ['United States', 'Utah'], remote: 'prefer' }), page = (n: number, title: string, at: object) => [`${AT}/job/${n}/deployed-engineer`, markup(title, '', { jobLocation: { address: at } })] as const
  const jobs = [page(1, 'Deployed Engineer (FDE) - Remote', {}), page(2, 'Deployed Engineer', { addressLocality: 'Work At Home' }), page(3, 'Deployed Engineer, Remote Sensing', { addressLocality: 'Reno', addressRegion: 'NV' }), page(4, 'Deployed Engineer', { addressLocality: 'Boston', addressRegion: 'MA' })]
  const { get } = site({ [`${AT}/sitemap.xml`]: map(...jobs.map(j => j[0])), ...Object.fromEntries(jobs) })
  await addBoards(hunt, [`Big Diner ${AT}/`], get)
  assert.deepEqual((await scan(hunt, { limit: 10 }, get)).found.map(f => `${f.role} ${f.remote}`).sort(), ['Deployed Engineer (FDE) - Remote true', 'Deployed Engineer true'])
})

test('with a town and the whole country in their places, the town comes first and only what is near is opened', async () => {
  const hunt = hunter({ places: ['Tampa, FL', 'United States'] }), far = Array.from({ length: 30 }, (_, i) => `${AT}/job/boise/general-manager/282/${2000 + i}`), near = `${AT}/job/tampa/general-manager/282/1001`
  const { get, asked } = site({ [`${AT}/sitemap.xml`]: map(...far, near), ...Object.fromEntries(far.map(u => [u, markup('General Manager', 'Boise')])), [near]: markup('General Manager', 'Tampa') })
  await addBoards(hunt, [`Big Diner ${AT}/`], get)
  const before = asked.length, s = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual([s.found.map(f => f.place), asked.slice(before)], [['Tampa, FL'], [near]])
})

test('one posting on an employer\'s own site can be read by its link', async () => {
  const job = `${AT}/job/general-manager/1001`, { get } = site({ [job]: markup('General Manager', 'Tampa') })
  assert.equal((await readPosting(get, job, NOW))?.role, 'General Manager')
  assert.equal(await readPosting(site({ [job]: 500 }).get, job, NOW), null)
})

test('a hybrid job on Workable is not called remote, though its markup says so', () => {
  const at = (kind: string) => fromPage(markup('Electrician', 'Tampa', { jobLocationType: 'TELECOMMUTE' }), `https://jobs.workable.com/view/Ab1/${kind}-electrician-in-tampa`, new Date('2026-03-04'))!.remote
  assert.deepEqual([at('remote'), at('hybrid')], [true, null])
})
test('the older markup, inside the page itself, is read too', () => {
  const l = fromPage(`<div itemscope itemtype="http://schema.org/JobPosting"><span itemprop="jobLocation" itemscope itemtype="http://schema.org/Place"><meta itemprop="addressLocality" content="Tampa"><meta itemprop="addressRegion" content="FL"></span><meta itemprop="datePosted" content="Fri Feb 20 08:00:00 UTC 2026"><meta itemprop="hiringOrganization" content="Big Diner"><span itemprop="title">Cook &amp; Baker</span><span itemprop="description"><span>Bake</span> bread.<p>Pays $18 to $22 an hour</p></span><span>Not this</span></div>`, `${AT}/job/1`, NOW)!
  assert.deepEqual([l.company, l.role, l.place, l.posted, l.pay?.max, /bread/.test(l.text!), /Not this/.test(l.text!)], ['Big Diner', 'Cook & Baker', 'Tampa, FL', '2026-02-20T08:00:00.000Z', 22, true, false])
})

test('a pay markup with only the low end gives way to the range in the words', () => {
  const l = fromPage(markup('Cook', 'Tampa', { description: 'Pay range: $118,450.00 - $236,900.00', baseSalary: { currency: 'USD', value: { value: 118450, unitText: 'YEAR' } } }), `${AT}/job/1`, NOW)!
  assert.deepEqual([l.pay!.min, l.pay!.max], [118450, 236900])
})

test('a job listed once per language counts once, in English, and the newest are read first', async () => {
  const at = (p: string, day: string) => `<url><loc>${AT}/${p}</loc><lastmod>${day}</lastmod></url>`
  const { get } = site({ [`${AT}/sitemap.xml`]: `<urlset>${at('de/job/koch/R-92903', '2026-02-01')}${at('en/job/cook/R-92903', '2026-02-01')}${at('en/job/baker/R-92904', '2026-02-20')}</urlset>` })
  assert.deepEqual((await siteLinks(get, 'jobs.bigdiner.com')).links, [`${AT}/en/job/baker/R-92904`, `${AT}/en/job/cook/R-92903`])
})

test('a compressed list of jobs is opened', async () => {
  const get = (async (u: string | URL | Request) => String(u).endsWith('.gz') ? new Response(gzipSync(map(`${AT}/job/cook/1001`))) : String(u).endsWith('robots.txt') ? new Response(`Sitemap: ${AT}/jobs.xml.gz`) : new Response('', { status: 404 })) as typeof fetch
  assert.deepEqual((await siteLinks(get, 'jobs.bigdiner.com')).links, [`${AT}/job/cook/1001`])
})

test('from a company\'s home page, the way to its jobs is found, whoever runs the job site', async () => {
  const home = 'https://www.mercy.org', a = (url: string, says: string) => `<a href="${url}">${says}</a>`
  const add = async (files: Record<string, string | number>) => { const hunt = hunter(), r = await addBoards(hunt, [`Mercy ${home}`], site(files).get); return { ...r, followed: boards(hunt).map(b => `${b.ats}/${b.board}`), at: pages(hunt).map(p => p.url) } }
  const board = await add({ [home]: a('/careers', 'Careers'), [`${home}/careers`]: a('https://job-boards.greenhouse.io/mercyhealth/jobs/1', 'Nurse'), 'https://boards-api.greenhouse.io/v1/boards/mercyhealth/jobs?content=true': JSON.stringify({ jobs: [{ id: 1, title: 'Nurse', absolute_url: 'https://job-boards.greenhouse.io/mercyhealth/jobs/1', location: { name: 'Tampa' }, content: 'x' }] }) })
  assert.deepEqual([board.followed, board.at], [['greenhouse/mercyhealth'], []])
  const busy = await add({ [home]: a('https://apply.workable.com/mercy/', 'Careers'), 'https://apply.workable.com/api/v1/widget/accounts/mercy?details=true': 429 })
  assert.deepEqual([busy.followed, busy.at], [['workable/mercy'], []], 'a board that is busy is still theirs')
  const job = 'https://jobs.bigsystem.org/mercy/job/1001/General-Manager', parent = await add({ [home]: a('/student-careers', 'Student careers') + a('/about/careers', 'Careers'), [`${home}/about/careers`]: a('https://jobs.bigsystem.org/internal', 'Staff: internal jobs') + a('https://jobs.bigsystem.org/mercy', 'View open positions'), 'https://jobs.bigsystem.org/sitemap.xml': map(job), [job]: markup('General Manager', 'Tampa') })
  assert.deepEqual(parent.followed, ['site/jobs.bigsystem.org'])
  const shut = await add({ [home]: a('/careers', 'Careers'), [`${home}/careers`]: a('https://mercy.wd1.myworkdayjobs.com/External', 'Search jobs') })
  assert.deepEqual([shut.followed, shut.at], [[], ['https://mercy.wd1.myworkdayjobs.com/External']], 'the person is sent to the job list, not the home page')
  const no = { get: site({ [`${home}/robots.txt`]: 'User-agent: *\nDisallow: /', [home]: a('/careers', 'Careers') }), hunt: hunter() }
  await addBoards(no.hunt, [`Mercy ${home}`], no.get.get)
  assert.deepEqual([pages(no.hunt).map(p => p.url), no.get.asked.includes(home)], [[home], false], 'a site that says no is not opened')
})

test('a closed posting\'s footer link to the job site\'s privacy policy is not the way to their jobs. 2026-12-22: a dead Paylocity link filed paylocity.com/privacy as the careers page', async () => {
  const dead = 'https://recruiting.paylocity.com/Recruiting/Jobs/Details/3888021', a = (url: string, says: string) => `<a href="${url}">${says}</a>`
  const hunt = hunter(), r = await addBoards(hunt, [`Hawkes Learning ${dead}`], site({ [dead]: `<p>Job Not Found. We're sorry, that job does not exist or is not currently active.</p>${a('https://www.paylocity.com/privacy/', 'Privacy Policy')}${a('https://www.paylocity.com/sms-terms/', 'SMS Terms and Conditions')}` }).get)
  assert.ok(!pages(hunt).some(p => /privacy|terms/.test(p.url)), pages(hunt).map(p => p.url).join())
  assert.ok(!r.by_hand.some(l => /privacy|terms/.test(l)), r.by_hand.join())
})
test('an address that now belongs to somebody else is left out, and a company that moved house is not', async () => {
  const moved = (to: string, html: string) => (async (u: string | URL | Request) => { const r = new Response(String(u).startsWith('https://www.relaxdental.com/') && !String(u).includes('robots') ? html : '', { status: String(u).includes('robots') || !String(u).includes('relaxdental') ? 404 : 200 }); Object.defineProperty(r, 'url', { value: to }); return r }) as typeof fetch
  const hunt = hunter(), name = 'Relax Dental https://www.relaxdental.com/'
  hunt.db.prepare('insert into pages (company, url, added_at) values (?,?,?)').run('Relax Dental', 'https://www.relaxdental.com/', NOW.toISOString())
  const taken = await addBoards(hunt, [name], moved('https://lucky-slots.example.net/win', '<html><h1>Spin and win</h1></html>'))
  assert.equal(pages(hunt).length, 0); assert.match(taken.missing[0]!, /lucky-slots\.example\.net, a different site that never mentions them/)
  const renamed = await addBoards(hunt, [name], moved('https://www.brightsmiles.example.net/', '<html><h1>Bright Smiles</h1><p>Formerly Relax Dental.</p></html>'))
  assert.equal(renamed.missing.length, 0); assert.equal(pages(hunt).length, 1)
  assert.equal((await addBoards(hunt, [name], moved('https://careers.relaxdental.com/', '<html><h1>Work here</h1></html>'))).missing.length, 0)
  assert.equal(pages(hunt).length, 1)
  assert.deepEqual(await dropMoved(hunt, moved('https://www.relaxdental.com/', '<html><h1>Relax Dental</h1></html>')), [])
  assert.match((await dropMoved(hunt, moved('https://lucky-slots.example.net/win', '<html><h1>Spin and win</h1></html>')))[0]!, /^Relax Dental: .* now goes to lucky-slots/)
  assert.equal(pages(hunt).length, 0)
})

test('a short name has to stand on its own: UPS is not in "groups", and Gap is not in "big app"', () => {
  for (const [page, company] of [['Spin and win. Join our groups today', 'UPS'], ['The big app for slots', 'Gap']] as const) assert.equal(namesThem(page, company), false, company)
  for (const [page, company] of [['Careers at UPS', 'UPS'], ['Work at Gap Inc.', 'Gap'], ['Formerly Relaxation Dental Specialties.', 'Relaxationdentalspecialties'], ['The Home Depot careers', 'HomeDepot'], ['Jobs at AT&amp;T', 'AT&T'], ['Wendy’s is hiring', "Wendy's"]] as const) assert.equal(namesThem(page, company), true, company)
})

const duties = Array.from({ length: 12 }, (_, i) => `<li>Bake loaf number ${i + 1} before the doors open at six</li>`).join('')
const shown = (title: string, more = '') => `<html><head><title>Corner Bakery</title></head><body><nav><h3>Morning Baker</h3>Home About</nav><h1>Careers</h1><h2>${title}</h2><p>Provo, Utah &middot; $19 to $23 an hour</p><h3>What you&#39;ll do</h3><ul>${duties}</ul><h3>Requirements</h3><p>Two years of experience with sourdough.</p><h3>Benefits</h3><p>Health insurance after 60 days.</p>${more}</body></html>`

test('a posting with no hidden data is kept as the page shows it, from its title to the form', () => {
  const t = asWritten(shown('Morning Baker', '<p>Apply now</p><form><label>First name</label>Upload a resume</form><p>Cookies help us.</p>'), 'Morning Baker')!
  assert.match(t, /^Provo, Utah · \$19 to \$23 an hour\n/)
  assert.match(t, /- Bake loaf number 12 before/)
  assert.match(t, /Health insurance after 60 days\.$/)
  assert.doesNotMatch(t, /First name|Cookies|Home About|Apply now/)
})

test('the next jobs on the page are not part of this one', () => {
  for (const next of ['Similar Jobs', 'Other open roles', 'More jobs', 'All open positions', 'SIMILAR <span>JOB RESULTS</span>', 'Related job openings', 'Still looking?'])
    assert.doesNotMatch(asWritten(shown('Morning Baker', `<h2>${next}</h2><p>Night Baker, requirements: experience</p>`), 'Morning Baker')!, /Night Baker/, next)
})

test('a job that says too little is never filled out with the next one on the page', () => {
  const thin = `<h1>Morning Baker</h1><ul>${duties}</ul><h2>Similar jobs</h2><h3>Night Baker</h3><p>Responsibilities, requirements, experience, salary and benefits.</p>`
  assert.equal(asWritten(thin, 'Morning Baker'), null)
  const t = asWritten(thin.replace('</ul>', '</ul><p>Deliverables: bread. Requirements: experience with ovens. Rate: $22.</p>'), 'Morning Baker')!
  assert.match(t, /Rate: \$22\.$/)
  assert.match(asWritten(`<h1>Morning Baker</h1><h2>More jobs</h2><p>Night Baker</p><ul>${duties}</ul><p>Requirements: experience. You will bake. Salary $40,000.</p>`, 'Morning Baker')!, /Salary/)
})

test('a page that is not this job is left alone: another title, a list of jobs, a closed ad, or no words to read', () => {
  assert.equal(asWritten(shown('Pastry Chef'), 'Morning Baker'), null)
  assert.equal(asWritten('<h1>Open jobs</h1><h3>Morning Baker</h3><p>Provo</p><h3>Night Baker</h3><p>Orem</p>', 'Morning Baker'), null)
  assert.equal(asWritten('<h1>Morning Baker</h1><p>This job is no longer open.</p>', 'Morning Baker'), null)
  assert.equal(asWritten('<html><title>Morning Baker</title><body><div id="root"></div><script>var a=1</script></body></html>', 'Morning Baker'), null)
  assert.equal(asWritten(shown('Morning Baker'), ''), null)
})

test('a page whose only mention of the job is its tab title is read from the top', () => {
  const page = shown('Come bake with us').replace('Corner Bakery', 'Morning Baker at Corner Bakery')
  assert.match(asWritten(page, 'Morning Baker')!, /Bake loaf number 12/)
})

test('hidden data still wins, and a closed job with hidden data is not read off the page instead', async () => {
  const url = `${AT}/job/1`, open = shown('Cook', markup('Cook', 'Tampa')), closed = shown('Cook', markup('Cook', 'Tampa', { validThrough: '2026-02-28' }))
  assert.equal((await readPosting(site({ [url]: open }).get, url, NOW, 'Cook'))!.shown, undefined)
  assert.equal(await readPosting(site({ [url]: closed }).get, url, NOW, 'Cook'), null)
  assert.equal((await readPosting(site({ [url]: shown('Cook') }).get, url, NOW, 'Cook'))!.shown, true)
  assert.equal(await readPosting(site({ [url]: shown('Cook') }).get, url, NOW), null)
  assert.equal(await readPosting(site({ [url]: shown('Cook'), [`${AT}/robots.txt`]: 'User-agent: *\nDisallow: /job/' }).get, url, NOW, 'Cook'), null)
})
