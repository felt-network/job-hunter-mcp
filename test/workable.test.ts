import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addBoards, scan } from '../src/boards.ts'
import { fromSearchPage, searchPages } from '../src/workable.ts'
import { aHunt, answerWith } from './helpers.ts'

const broad = (p: string) => /united states|canada/i.test(p)
const job = (n: number, title: string, company: string, town: string, more = {}) => ({ state: 'published', title, url: `https://jobs.workable.com/view/Ab${n}/some-title-${n}`, description: '<p>Say "hello" to { every } guest.</p>', requirementsSection: '<ul><li>1 year at a desk</li></ul>', benefitsSection: '<p>$41,000 - $45,000 a year</p>', locations: [`${town}, Idaho, United States`], workplace: 'on_site', created: '2026-03-01T00:00:00Z', company: { title: company }, ...more })
const page = (...jobs: object[]) => `<html><script>window.jobBoard = { supportedLanguages: [], initialState: ${JSON.stringify({ 'api/v1/jobs': { data: { jobs } } })}, other: { a: 1 } }</script></html>`
const web = (pages: Record<string, string>, rest: Record<string, unknown> = {}) => answerWith({ ...Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, new Response(v)])), ...rest })

test('it looks in their towns first, and for remote work in their country', () => {
  const at = (places: string[], remote: 'only' | 'any', titles = ['Office Manager']) => searchPages({ places, remote }, titles, broad).map(u => u.slice(33))
  assert.deepEqual(at(['Boise, ID', 'United States'], 'any'), ['boise-id/office-manager-jobs', 'united-states-of-america/remote-office-manager-jobs'])
  assert.deepEqual(at(['Boise, ID', 'Canada'], 'only'), ['canada/remote-office-manager-jobs'])
  assert.deepEqual(at(['United States'], 'any'), ['united-states-of-america/office-manager-jobs'])
  assert.equal(at(['A', 'B', 'C', 'D'], 'any', ['One', 'Two', 'Three', 'Four', 'Five']).length, 12)
  assert.deepEqual(at([], 'any'), [])
})
test('a job on the search page comes with its words, its pay and its place', () => {
  const [l] = fromSearchPage(page(job(1, 'Office Manager ', 'Alder Dental', 'Boise')))
  assert.deepEqual([l!.key, l!.role, l!.company, l!.place, l!.remote, l!.pay!.max], ['workable-view:Ab1', 'Office Manager', 'Alder Dental', 'Boise, Idaho, United States', false, 45_000]); assert.match(l!.text!, /1 year at a desk/)
  assert.throws(() => fromSearchPage('<html></html>'), /its page has changed/)
})
test('with no employers followed, a scan still finds jobs, under their floor left out, and none twice', async () => {
  const { hunt } = aHunt(); hunt.setRules({ titles: ['Office Manager'], places: ['Boise, ID'], pay_floor: 42_000 })
  const found = page(job(1, 'Office Manager', 'Alder Dental', 'Boise'), job(2, 'Office Manager', 'Low Pay', 'Boise', { benefitsSection: '<p>$30,000 - $32,000 a year</p>' }), job(3, 'Office Manager', 'Beans', 'Boise'), job(4, 'Office Manager', 'Kept', 'Boise'), job(5, 'Welder', 'Forge', 'Boise'))
  hunt.saveJob({ company: 'Kept', role: 'Office Manager', url: 'https://kept.example/1' }, 'agent')
  const beans = { name: 'Beans', jobs: [{ title: 'Office Manager', shortcode: 'B1', locations: [{ city: 'Boise', region: 'Idaho', country: 'United States' }], description: '<p>Run the office.</p>' }] }
  const alone = await scan(hunt, { limit: 10 }, web({ '/search/boise-id/office-manager-jobs': found }))
  assert.deepEqual([alone.read, alone.searched, alone.found.map(f => f.company).sort(), alone.left_out['pay']], [0, { pages: 1, jobs: 5, trouble: null }, ['Alder Dental', 'Beans'], 1])
  const { hunt: other } = aHunt(), get = (): typeof fetch => web({ '/search/boise-id/office-manager-jobs': found }, { 'accounts/beans': beans }); other.setRules({ titles: ['Office Manager'], places: ['Boise, ID'] }); await addBoards(other, ['workable/beans'], get())
  assert.deepEqual((await scan(other, { limit: 10 }, get())).found.filter(f => f.company === 'Beans').map(f => f.url), ['https://apply.workable.com/beans/j/B1/'])
})
test('a suburb Workable counts as near their town is kept, and another state is not', async () => {
  const { hunt } = aHunt(); hunt.setRules({ titles: ['Office Manager'], places: ['Boise, ID'] })
  const r = await scan(hunt, { limit: 10 }, web({ '/search/boise-id/office-manager-jobs': page(job(1, 'Office Manager', 'Alder', 'Meridian'), job(2, 'Office Manager', 'Far', 'x', { locations: ['Montgomery, Alabama, United States'] })) }))
  assert.deepEqual([r.found.map(f => f.company), r.left_out['place']], [['Alder'], 1])
})
test('when Workable asks programs to stay out, or asks for a pause, it stops and says so', async () => {
  const { hunt } = aHunt(); hunt.setRules({ titles: ['Office Manager'], places: ['Boise, ID'] })
  const shut = await scan(hunt, { limit: 5 }, web({ '/robots.txt': 'User-agent: *\nDisallow: /search/' })); assert.match(shut.searched!.trouble!, /stay out/)
  const busy = await scan(hunt, { limit: 5 }, web({}, { '/search/': new Response('', { status: 429 }) })); assert.match(busy.searched!.trouble!, /pause/)
})
