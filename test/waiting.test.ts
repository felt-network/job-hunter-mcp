import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { CalendarSync, Vault } from '../src/calendar/sync.ts'
import { catches } from '../src/text.ts'
import { hunterServer, todayText } from '../src/tools.ts'
import { changed, lookAgain, LOOK_PATIENCE, movedFrom, sayChanged, stillFits, takenOff } from '../src/waiting.ts'
import { onBoard } from '../src/boards.ts'
import { aHunt, ASHBY } from './helpers.ts'

const BOARD = 'https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true', URL_ = 'https://job-boards.greenhouse.io/acme/jobs/7'
const ABOUT = `${'We build tools that help small shops keep their books. '.repeat(40)}You have 6+ years building web products.`, MOVED = 'For this position, the successful applicant will need to be based in San Francisco, CA.'
const board = (jobs: { text: string, place?: string }[] | null) => (async (u: string | URL | Request) => {
  assert.equal(String(u), BOARD)
  return jobs === null ? new Response('no', { status: 503 }) : Response.json({ jobs: jobs.map(j => ({ id: 7, title: 'Product Engineer', absolute_url: URL_, location: { name: j.place ?? 'Remote, US' }, content: `<p>${j.text}</p>` })) })
}) as typeof fetch
const held = (description: string | null = ABOUT) => {
  const h = aHunt(), job = h.hunt.saveJob({ company: 'Acme', role: 'Product Engineer', url: URL_, ...(description ? { description } : {}) }, 'agent').job
  h.hunt.handOver(job.id, 'It has a human check at the end.', [])
  return { ...h, job, next: (day: number) => { h.clock.now = `2026-03-${String(day).padStart(2, '0')}T16:00:00.000Z` } }
}
const told = (hunt: Parameters<typeof changed>[0]) => todayText({ hunt, sync: { status: () => ({ kind: 'none', read_only: [] }) } as never, who: 'agent', dashboard: () => null })
async function aCaller(hunt: Parameters<typeof changed>[0], get: typeof fetch) {
  const [a, b] = InMemoryTransport.createLinkedPair(), client = new Client({ name: 'test', version: '1' })
  await hunterServer({ hunt, sync: new CalendarSync(hunt, new Vault(mkdtempSync(join(tmpdir(), 'jh-')))), who: 'agent', dashboard: () => null, get }).connect(a); await client.connect(b)
  return async (name: string, args: Record<string, unknown>) => ((await client.callTool({ name, arguments: args })).content as { text: string }[])[0]!.text
}

test('a line about where they must live is one that rules people out', () => {
  for (const l of [MOVED, 'You must be located in Ohio.', 'Candidates are required to reside within 50 miles of Boise.', 'You must be willing to relocate to Austin.']) assert.deepEqual(catches(l), [l])
  for (const l of ['Our company is based in Boise.', 'The team is located in three cities.', 'You have to love working in small groups.']) assert.deepEqual(catches(l), [])
})
test('a posting that changes while it waits on the person says so, in its own words', async () => {
  const { hunt } = held()
  await lookAgain(hunt, board([{ text: `${ABOUT} ${MOVED}` }]))
  assert.deepEqual(changed(hunt).map(c => c.lines), [[MOVED]])
  assert.match(told(hunt), /CHANGED WHILE THEY WAITED[^]*Acme, Product Engineer\. It now says: "For this position/)
})
test('a posting that still says the same is never mentioned', async () => {
  const { hunt, next } = held()
  for (const d of [4, 5, 6]) { next(d); await lookAgain(hunt, board([{ text: ABOUT }])); assert.deepEqual(changed(hunt), []) }
  assert.doesNotMatch(told(hunt), /CHANGED WHILE/)
})
test('a summary an agent typed gives way to the posting, so the posting is not called changed', async () => {
  const { hunt } = aHunt(), text = `${ABOUT} ${MOVED}`, say = await aCaller(hunt, (async (u: string | URL | Request) => (String(u) === BOARD ? board([{ text }])(u) : Response.json({ id: 7, title: 'Product Engineer', absolute_url: URL_, location: { name: 'Remote, US' }, content: `<p>${text}</p>` }))) as typeof fetch)
  await say('save_jobs', { jobs: [{ company: 'Acme', role: 'Product Engineer', url: URL_, place: 'Remote, US', description: 'Builds tools for shops. Remote.' }] })
  const id = hunt.allJobs()[0]!.id
  assert.equal(hunt.job(id).description, text)
  hunt.handOver(id, 'They want your own words.', []); await lookAgain(hunt, board([{ text }]))
  assert.deepEqual(changed(hunt), [])
})
test('a summary is kept when the posting can\'t be read', async () => {
  const { hunt } = aHunt(), say = await aCaller(hunt, (async () => new Response('no', { status: 503 })) as unknown as typeof fetch)
  assert.doesNotMatch(await say('save_jobs', { jobs: [{ company: 'Acme', role: 'Product Engineer', url: URL_, description: 'Builds tools for shops.' }] }), /none is kept/)
  assert.equal(hunt.allJobs()[0]!.description, 'Builds tools for shops.')
})
test('what was already different before the first look is not missed', async () => {
  const there = held(); there.hunt.changeJob(there.job.id, { place: 'Remote, US', remote: true })
  await lookAgain(there.hunt, board([{ text: ABOUT, place: 'San Francisco Bay Area, CA' }])); assert.equal(sayChanged(changed(there.hunt)[0]!), 'It gives the place as San Francisco Bay Area, CA. It was Remote, US before.')
  for (const says of ['#LI-REMOTE', 'This is a remote-first role with the flexibility to work from an office.', 'This role is fully remote.']) {
    const h = held(); h.hunt.changeJob(h.job.id, { place: 'Remote', remote: true })
    await lookAgain(h.hunt, board([{ text: `${ABOUT} ${says}`, place: 'New York, NY' }])); assert.deepEqual(changed(h.hunt), [], says)
  }
  const bare = held('Short note.')
  await lookAgain(bare.hunt, board([{ text: `${ABOUT} ${MOVED}` }])); assert.match(sayChanged(changed(bare.hunt)[0]!), /^It says: .*San Francisco/)
})
test('one saved as remote whose own job list says hybrid is brought back to them', async () => {
  const at = async (workplaceType: string, location = 'New York') => {
    const { hunt } = aHunt(), id = ASHBY.split('/').at(-1)!, job = hunt.saveJob({ company: 'Acme', role: 'Product Engineer', url: ASHBY, place: 'New York', remote: true, description: ABOUT }, 'agent').job
    hunt.handOver(job.id, 'It has a human check at the end.', [])
    await lookAgain(hunt, (async () => Response.json({ jobs: [{ id, title: 'Product Engineer', location, isRemote: true, workplaceType, jobUrl: ASHBY, descriptionPlain: ABOUT }] })) as unknown as typeof fetch)
    return changed(hunt).map(sayChanged)
  }
  assert.deepEqual(await at('Hybrid'), ['It gives the place as New York. It was New York, Remote before.'])
  assert.deepEqual(await at('Remote'), [])
})
test('two ways of writing the same place are not a move', () => {
  for (const [a, b] of [['Remote, US', 'Remote - US'], ['Remote', 'United States'], ['Remote US, or Provo UT office', 'San Mateo, California / Remote - United States'], ['Remote, Americas', 'Americas (US time zones)'], ['Boise', 'Boise, ID'], ['United States', 'Austin, TX'], ['Boise', 'Remote']]) assert.equal(movedFrom(a!, b!), false, `${a} | ${b}`)
  for (const [a, b] of [['Remote, US', 'San Francisco, CA, US'], ['Remote', 'New York, NY, United States; USA'], ['Boise, ID', 'Austin, TX']]) assert.equal(movedFrom(a!, b!), true, `${a} | ${b}`)
})
test('one taken down says so, and a job list that does not answer is no news', async () => {
  const { hunt, next } = held()
  await lookAgain(hunt, board(null)); assert.deepEqual(changed(hunt), [])
  next(6); await lookAgain(hunt, board([])); assert.match(sayChanged(changed(hunt)[0]!), /isn't on their job list/)
  next(8); await lookAgain(hunt, board([{ text: ABOUT }])); assert.deepEqual(changed(hunt), [], 'back again')
})
test('only the posting\'s own words, as it stands now, settle one', async () => {
  const { hunt, next, job } = held(), now = board([{ text: `${ABOUT} ${MOVED}` }]), fits = (words: string, get = now) => stillFits(hunt, job.id, words, get)
  await lookAgain(hunt, now)
  await assert.rejects(fits('It is a great match for their skills'), /aren't in the posting/)
  await assert.rejects(fits('the successful applicant will need to be based in San Francisco'), /could rule them out/)
  await assert.rejects(fits('You have 6+ years building web products.', board(null)), /couldn't be read/)
  hunt.changeJob(job.id, { fit: 'good', fit_why: 'A match', needs: [{ ask: 'six years', have: 'eight', must: true }] } as never); assert.equal(changed(hunt).length, 1, 'a new reason alone clears nothing')
  await fits('You have 6+ years building web products.'); assert.deepEqual(changed(hunt), [])
  next(6); await lookAgain(hunt, now); assert.deepEqual(changed(hunt), [])
  next(8); await lookAgain(hunt, board([{ text: `${ABOUT} ${MOVED} The role is hybrid, 3 days a week in the office.` }])); assert.equal(changed(hunt)[0]!.lines.length, 1)
  next(10); await lookAgain(hunt, board([])); await assert.rejects(fits('You have 6+ years building web products.'), /isn't on Acme's job list/)
  hunt.log({ job_id: job.id, kind: 'closed', text: 'They took it down', who: 'agent' }); assert.deepEqual(changed(hunt), [])
})
test('today looks for itself, and one an agent takes off their list is said on the page', async () => {
  const { hunt, job } = held(), call = await aCaller(hunt, board([{ text: `${ABOUT} ${MOVED}` }]))
  assert.match(await call('today', {}), /CHANGED WHILE THEY WAITED[^]*tell the person now/)
  await call('log_event', { events: [{ job_id: job.id, kind: 'skipped', text: 'It now needs San Francisco, and you said no moving.' }] })
  assert.deepEqual(takenOff(hunt).map(t => [t.company, t.why]), [['Acme', 'It now needs San Francisco, and you said no moving.']]); assert.doesNotMatch(await call('today', {}), /CHANGED WHILE/)
})
test('it asks a job list once in a day, however many of its jobs are waiting', async () => {
  const { hunt } = held(); let n = 0
  const second = hunt.saveJob({ company: 'Acme', role: 'Designer', url: URL_.replace('/7', '/8') }, 'agent').job; hunt.handOver(second.id, 'Human check.', [])
  const counting = ((u: string) => { n++; return board([{ text: ABOUT }])(u) }) as typeof fetch
  await lookAgain(hunt, counting); await lookAgain(hunt, counting); assert.equal(n, 1)
})

test('a job linked from the employer\'s own site is found on the board behind it, and checked like the rest', async () => {
  const { hunt, clock } = aHunt(), own = 'https://www.bigco.com/careers/post?gh_jid=62805', asked: string[] = []
  const get = (async (u: string | URL | Request) => {
    const at = String(u); asked.push(at)
    if (at === 'https://www.bigco.com/robots.txt') return new Response('User-agent: *\nAllow: /')
    if (at === own) return new Response('<script src="https://boards.greenhouse.io/embed/job_board/js?for=Stage"></script>')
    if (at === 'https://boards-api.greenhouse.io/v1/boards/stage/jobs/62805') return Response.json({ id: 62805 })
    if (at === 'https://boards-api.greenhouse.io/v1/boards/stage/jobs?content=true') return Response.json({ jobs: [{ id: 62805, title: 'Engineer', absolute_url: own, location: { name: 'Remote' }, content: ABOUT }] })
    return new Response('', { status: 404 })
  }) as typeof fetch
  const job = hunt.saveJob({ company: 'Big Co', role: 'Engineer', url: own, place: 'Remote', description: ABOUT }, 'agent').job; hunt.handOver(job.id, 'Human check.', [])
  await lookAgain(hunt, get); assert.equal(hunt.job(job.id).url, 'https://job-boards.greenhouse.io/stage/jobs/62805'); assert.deepEqual(changed(hunt), [])
  clock.now = '2026-03-06T16:00:00.000Z'; asked.length = 0; await lookAgain(hunt, get); assert.deepEqual(asked, ['https://boards-api.greenhouse.io/v1/boards/stage/jobs?content=true'], 'their site is asked once')
})
test('a board named after the company is tried before their site is read, and one that is not found changes nothing', async () => {
  const asked: string[] = [], get = (async (u: string | URL | Request) => { asked.push(String(u)); return String(u) === 'https://boards-api.greenhouse.io/v1/boards/toast/jobs/85021' ? Response.json({ id: 85021 }) : new Response('', { status: 404 }) }) as typeof fetch
  assert.equal(await onBoard(get, 'https://careers.toasttab.com/jobs?gh_jid=85021', 'Toast, Inc.'), 'https://job-boards.greenhouse.io/toast/jobs/85021'); assert.ok(asked.every(a => a.startsWith('https://boards-api.greenhouse.io/')))
  for (const u of ['https://nobody.example.com/jobs?gh_jid=99999', 'https://example.com/jobs/7', ASHBY]) assert.equal(await onBoard(get, u, 'Nobody'), u)
})
test('today answers on time when a job board never does, and looks again next time', async () => {
  const { hunt } = held()
  let asked = 0
  const silent = (async () => { asked++; return new Promise<Response>(() => {}) }) as typeof fetch
  const say = await aCaller(hunt, silent), began = Date.now()
  const text = await say('today', {})
  assert.ok(Date.now() - began < LOOK_PATIENCE + 2_000, `today took ${Date.now() - began} ms`)
  assert.ok(asked > 0)
  assert.match(text, /THE HUNT: 1 saved/)
})
