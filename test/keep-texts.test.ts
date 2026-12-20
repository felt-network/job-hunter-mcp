import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Hunt } from '../src/hunt.ts'
import { keepTexts } from '../src/waiting.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const jobs = (...ids: number[]) => ({ jobs: ids.map(id => ({ id, title: 'Product Engineer', absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${id}`, location: { name: 'Remote' }, content: `<p>Posting ${id} in full.</p>` })), meta: { total: ids.length } })
function web(files: Record<string, unknown>) {
  const asked: string[] = []
  const get = (async (u: string | URL | Request) => { const url = String(u); asked.push(url); const k = Object.keys(files).find(f => url.includes(f)); return k === undefined ? new Response('', { status: 404 }) : typeof files[k] === 'string' ? new Response(files[k]) : typeof files[k] === 'number' ? new Response('', { status: files[k] }) : Response.json(files[k]) }) as typeof fetch
  return { get, asked }
}
const save = (hunt: Hunt, n: number, more: object = {}) => hunt.saveJob({ company: 'Acme', role: 'Product Engineer', url: `https://job-boards.greenhouse.io/acme/jobs/${n}`, ...more }, 'agent').job.id
const page = (bullets: number) => `<h1>Product Engineer</h1><h3>What you will do</h3><ul>${'<li>Build the booking page that small clinics use every day</li>'.repeat(bullets)}</ul><h3>Requirements</h3><p>Five years of experience.</p><h3>Pay</h3><p>$150,000 a year.</p>`

test('a job saved with no text gets it while the ad is still up, and one that has text is left alone', async () => {
  const { hunt } = aHunt(), a = save(hunt, 1), b = save(hunt, 2, { role: 'Staff Engineer', description: 'My own words.' }), { get, asked } = web({ 'boards/acme/jobs': jobs(1, 2) })
  assert.deepEqual((await keepTexts(hunt, get)).map(k => [k.job.id, k.shown]), [[a, false]])
  assert.deepEqual([hunt.job(a).description, hunt.job(b).description], ['Posting 1 in full.', 'My own words.'])
  const before = asked.length
  assert.deepEqual([await keepTexts(hunt, get), asked.length], [[], before])
})

test('an ad that has come down is asked for once, and a list that won\'t answer three times', async () => {
  const { hunt } = aHunt(); save(hunt, 9)
  const gone = web({ 'boards/acme/jobs': jobs(1) })
  await keepTexts(hunt, gone.get); const once = gone.asked.length; await keepTexts(hunt, gone.get)
  assert.equal(gone.asked.length, once)
  const other = aHunt().hunt, busy = web({ 'boards/acme/jobs': 503 }); save(other, 9)
  const asked: number[] = []
  for (let i = 0; i < 5; i++) { await keepTexts(other, busy.get); asked.push(busy.asked.length) }
  assert.ok(asked[0]! < asked[1]! && asked[1]! < asked[2]!)
  assert.deepEqual([asked[3], asked[4]], [asked[2], asked[2]])
})

test('jobs with a person in them come before ones only sent, and before ones only saved', async () => {
  const { hunt } = aHunt(), board: number[] = []
  const talking = save(hunt, 500, { role: 'Role 500' })
  hunt.log({ job_id: talking, kind: 'applied', text: 'Thank you for applying', who: 'agent' }); hunt.log({ job_id: talking, kind: 'reply', text: 'Can we talk on Thursday?', person: 'Ana', who: 'agent' })
  for (let n = 1; n <= 14; n++) { save(hunt, n, { role: `Role ${n}` }); board.push(n) }
  const first = await keepTexts(hunt, web({ 'boards/acme/jobs': jobs(500, ...board) }).get)
  assert.equal(first.length, 12); assert.ok(first.some(k => k.job.id === talking))
  assert.equal((await keepTexts(hunt, web({ 'boards/acme/jobs': jobs(500, ...board) }).get)).length, 3)
})

test('text off an ordinary page is kept only when there is enough of it, and the agent hears which ones those are', async () => {
  const { hunt } = aHunt(), rich = hunt.saveJob({ company: 'Corner Clinic', role: 'Product Engineer', url: 'https://clinic.com/jobs/1' }, 'agent').job.id, thin = hunt.saveJob({ company: 'Thin Clinic', role: 'Product Engineer', url: 'https://thin.com/jobs/1' }, 'agent').job.id, a = save(hunt, 1)
  const said = await (await callerOf(hunt, 'scan_boards', web({ 'clinic.com/jobs/1': page(16), 'thin.com/jobs/1': page(9), 'boards/acme/jobs': jobs(1) }).get))({})
  assert.match(said, new RegExp(`KEPT THE POSTING FOR 2 JOBS SAVED WITHOUT ONE, while it was still up: #${a} Acme, #${rich} Corner Clinic\\.`))
  assert.match(said, new RegExp(`#${rich} Corner Clinic was read off an ordinary web page, so it's marked on the job`))
  assert.deepEqual([/Build the booking page/.test(hunt.job(rich).description!), hunt.job(thin).description], [true, null])
})

test('whoever writes the notes later is told the text came off a page, until somebody saves the posting\'s own words', async () => {
  const { hunt } = aHunt(), id = hunt.saveJob({ company: 'Corner Clinic', role: 'Product Engineer', url: 'https://clinic.com/jobs/1' }, 'agent').job.id, WARNED = /THIS TEXT WAS READ OFF AN ORDINARY WEB PAGE/
  await keepTexts(hunt, web({ 'clinic.com/jobs/1': page(16) }).get)
  const find = await callerOf(hunt, 'find_jobs'), book = await callerOf(hunt, 'book'), change = await callerOf(hunt, 'save_jobs')
  assert.match(await find({ id }), WARNED)
  assert.match(await book({ job_id: id }), WARNED)
  await change({ jobs: [{ id, place: 'Remote' }] })
  assert.match(await find({ id }), WARNED)
  await change({ jobs: [{ id, description: 'Build the booking page. Five years of experience. Remote.' }] })
  assert.doesNotMatch(await find({ id }), WARNED)
  assert.doesNotMatch(await book({ job_id: id }), WARNED)
})

test('a site that never answers holds nobody up, and the others are still kept', async () => {
  const { hunt } = aHunt(), slow = hunt.saveJob({ company: 'Slow', role: 'Product Engineer', url: 'https://slow.com/jobs/1' }, 'agent').job.id, a = save(hunt, 1), quick = web({ 'boards/acme/jobs': jobs(1) }).get
  const get = (async (u: string | URL | Request) => (String(u).includes('slow.com') ? new Promise<Response>(() => {}) : quick(u))) as typeof fetch, from = Date.now()
  assert.deepEqual((await keepTexts(hunt, get, 60)).map(k => k.job.id), [a])
  assert.ok(Date.now() - from < 2000)
  assert.equal(hunt.job(slow).description, null)
})
