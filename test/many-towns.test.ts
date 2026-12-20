import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addBoards, openPostings, passOn, scan } from '../src/boards.ts'
import { callerOf } from './caller.ts'
import { aHunt, answerWith } from './helpers.ts'

type At = { id: number, at: string, title?: string, says?: string }
const board = (jobs: At[]) => answerWith({ 'boards/alder/jobs': { jobs: jobs.map(j => ({ id: j.id, title: j.title ?? 'Product Engineer', absolute_url: `https://job-boards.greenhouse.io/alder/jobs/${j.id}`, location: { name: j.at }, content: `<p>${j.says ?? 'Build the thing with us.'}</p>`, first_published: '2026-03-01T00:00:00Z' })), meta: { total: jobs.length } }, 'boards/alder': { name: 'Alder' } })
async function followed(places: string[] = []) {
  const { hunt, clock } = aHunt(); hunt.setRules({ titles: ['Product Engineer'], places, per_company: 3 })
  await addBoards(hunt, ['https://job-boards.greenhouse.io/alder'], board([{ id: 1, at: 'Remote' }]))
  return { hunt, clock }
}
const TOWNS: At[] = [{ id: 1, at: 'Boise, ID' }, { id: 2, at: 'Denver, CO' }, { id: 3, at: 'Austin, TX' }]

test('one job posted for three towns is shown once, names the others, and a pass settles them all', async () => {
  const { hunt } = await followed(), r = await scan(hunt, { limit: 10 }, board(TOWNS))
  assert.equal(r.found.length, 1); assert.deepEqual([...r.found[0]!.also!.map(a => a.place), r.found[0]!.place].sort(), ['Austin, TX', 'Boise, ID', 'Denver, CO'])
  assert.equal(r.left_out['the same job posted for another place'], 2); assert.deepEqual(r.held, [])
  passOn(hunt, [r.found[0]!.no], 'asks for Go')
  const next = await scan(hunt, { limit: 10 }, board(TOWNS)); assert.deepEqual([next.found.length, next.still.length, openPostings(hunt).length], [0, 0, 0])
})
test('a town that was not named when they passed is shown, because the town may have been the reason', async () => {
  const { hunt } = await followed(), r = await scan(hunt, { limit: 10 }, board(TOWNS)); passOn(hunt, [r.found[0]!.no], 'too far to drive')
  assert.deepEqual((await scan(hunt, { limit: 10 }, board([...TOWNS, { id: 4, at: 'Reno, NV' }]))).found.map(f => f.place), ['Reno, NV'])
})
test('a remote job passed on in one state is shown when it opens in another, since it may only take people there', async () => {
  const { hunt } = await followed(), ohio = { id: 1, at: 'Remote - Ohio' }, r = await scan(hunt, { limit: 10 }, board([ohio])); passOn(hunt, [r.found[0]!.no], 'only takes people in Ohio')
  assert.deepEqual((await scan(hunt, { limit: 10 }, board([ohio, { id: 5, at: 'Remote, UT' }]))).found.map(f => f.place), ['Remote, UT'])
})
test('the same title with different words is another opening, and so is the same text under another title', async () => {
  const { hunt } = await followed()
  assert.equal((await scan(hunt, { limit: 10 }, board([{ id: 1, at: 'Remote' }, { id: 2, at: 'Remote', says: 'Build the other thing.' }, { id: 3, at: 'Remote', title: 'Senior Product Engineer' }]))).found.length, 3)
})
test('where one of the towns is in their own state, that is the one shown', async () => {
  const { hunt } = await followed(); hunt.saveAnswer({ question: 'City and state', answer: 'Denver, Colorado', said_by: 'you' })
  assert.equal((await scan(hunt, { limit: 10 }, board(TOWNS))).found[0]!.place, 'Denver, CO')
})
test('while one is still to decide its copies stay away, and when it comes down one of them takes its place', async () => {
  const { hunt } = await followed(), r = await scan(hunt, { limit: 10 }, board(TOWNS)), shown = TOWNS.find(t => t.at === r.found[0]!.place)!, rest = TOWNS.filter(t => t !== shown)
  const again = await scan(hunt, { limit: 10 }, board(TOWNS)); assert.deepEqual([again.found.length, again.still.map(s => s.no), again.still[0]!.also!.length], [0, [r.found[0]!.no], 2])
  const later = await scan(hunt, { limit: 10 }, board(rest)); assert.deepEqual([later.found.length, later.still.length, later.found[0]!.also!.length], [1, 0, 1])
})
test('a job they saved settles its copies, and asking to see everything again brings back one', async () => {
  const { hunt } = await followed(), r = await scan(hunt, { limit: 10 }, board(TOWNS))
  hunt.saveJob({ company: 'Alder', role: 'Product Engineer', url: r.found[0]!.url }, 'agent')
  const next = await scan(hunt, { limit: 10 }, board(TOWNS)); assert.deepEqual([next.found.length, next.still.length], [0, 0])
  assert.equal((await scan(hunt, { limit: 10, again: true }, board(TOWNS))).found.length, 1)
})
test('a saved job they then skipped for its town leaves the other towns to judge', async () => {
  const { hunt } = await followed(), r = await scan(hunt, { limit: 10 }, board(TOWNS)), { job } = hunt.saveJob({ company: 'Alder', role: 'Product Engineer', url: r.found[0]!.url }, 'agent')
  hunt.log({ job_id: job.id, kind: 'skipped', text: 'too far to drive', who: 'agent' })
  const next = await scan(hunt, { limit: 10 }, board(TOWNS)); assert.deepEqual([next.found.length, next.found[0]!.also!.length], [1, 1])
})
test('copies a hunt passed on one by one before this are learned on the next scan', async () => {
  const { hunt } = await followed(); hunt.db.prepare("insert into seen (posting_key, first_seen, open, why, passed_at, url) values ('greenhouse:1', ?, 0, 'asks for Go', ?, 'https://job-boards.greenhouse.io/alder/jobs/1')").run(hunt.now().toISOString(), hunt.now().toISOString())
  assert.equal((await scan(hunt, { limit: 10 }, board([{ id: 1, at: 'Remote' }, { id: 2, at: 'Remote' }]))).found.length, 0)
})
test('pay that differs by town makes it another job, and so does remote beside on-site', async () => {
  const { hunt } = await followed()
  assert.equal((await scan(hunt, { limit: 10 }, board([{ id: 1, at: 'Boise, ID', says: 'Build it. $90,000 - $100,000 a year' }, { id: 2, at: 'Denver, CO', says: 'Build it. $120,000 - $140,000 a year' }, { id: 3, at: 'Remote', says: 'Build it. $90,000 - $100,000 a year' }]))).found.length, 3)
})
test('the agent reads every other place with its own link, and the one it saves keeps that link', async () => {
  const { hunt } = await followed(), call = await callerOf(hunt, 'scan_boards', board(TOWNS)), said = await call({})
  assert.match(said, /THE SAME JOB, word for word, is also posted for the places below\./)
  for (const t of TOWNS) assert.ok(said.includes(t.at) && said.includes(`/jobs/${t.id}`), t.at)
  assert.match(hunt.saveJob({ company: 'Alder', role: 'Product Engineer', url: 'https://job-boards.greenhouse.io/alder/jobs/3', place: 'Austin, TX' }, 'agent').job.url!, /jobs\/3$/)
  assert.equal((await scan(hunt, { limit: 10 }, board(TOWNS))).still.length, 0)
})
test('past ten places it says how many are left, and a pass leaves those for next time', async () => {
  const many = Array.from({ length: 14 }, (_, n) => ({ id: n + 1, at: `Town${'abcdefghijklmn'[n]}, OH` })), { hunt } = await followed(), said = await (await callerOf(hunt, 'scan_boards', board(many)))({})
  assert.match(said, /A pass settles every place named here\. 3 more places will be shown in a later scan/)
  passOn(hunt, openPostings(hunt).map(o => o.no), 'asks for Go')
  const next = await scan(hunt, { limit: 10 }, board(many)); assert.deepEqual([next.found.length, next.found[0]!.also!.length], [1, 2])
})
test('saving one of fourteen places brings back none of the others, named or not', async () => {
  const many = Array.from({ length: 14 }, (_, n) => ({ id: n + 1, at: `Town${'abcdefghijklmn'[n]}, OH` })), { hunt } = await followed(); await scan(hunt, { limit: 10 }, board(many))
  hunt.saveJob({ company: 'Alder', role: 'Product Engineer', url: 'https://job-boards.greenhouse.io/alder/jobs/14' }, 'agent')
  const next = await scan(hunt, { limit: 10 }, board(many)); assert.deepEqual([next.found.length, next.still.length], [0, 0])
})
test('a remote job posted by state comes up for the state they live in, and the others have their links', async () => {
  const { hunt } = await followed(); hunt.saveAnswer({ question: 'City and state', answer: 'Ogden, Utah', said_by: 'you' })
  const said = await (await callerOf(hunt, 'scan_boards', board([{ id: 1, at: 'Remote, OH' }, { id: 2, at: 'Remote, UT' }, { id: 3, at: 'Remote, TX' }])))({})
  assert.match(said, /jobs\/2\nRemote, UT[^]+THE SAME REMOTE JOB, word for word, is also posted for the places below\.[^]+Remote, (OH|TX): https:[^\n]+jobs\/[13]\n/)
})
