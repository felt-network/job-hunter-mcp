import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fits, follow } from '../src/boards.ts'
import { onTheirOwn, secondHand } from '../src/own.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const NOT_FOUND = () => new Response('{}', { status: 404 })
const ashby = (board: string, jobs: { title: string, location: string, text?: string }[]) => (async (url: string) => (String(url).includes(`/job-board/${board}?`)
  ? Response.json({ jobs: jobs.map((j, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, title: j.title, jobUrl: `https://jobs.ashbyhq.com/${board}/00000000-0000-4000-8000-00000000000${i}`, location: j.location, workplaceType: 'Remote', isRemote: true, descriptionPlain: j.text ?? 'About the job' })) })
  : NOT_FOUND())) as unknown as typeof fetch
const greenhouse = (board: string, company: string, jobs: { title: string, place: string }[]) => (async (url: string) => (String(url).includes(`/boards/${board}/jobs`)
  ? Response.json({ jobs: jobs.map((j, i) => ({ id: 900100 + i, title: j.title, company_name: company, absolute_url: `https://job-boards.greenhouse.io/${board}/jobs/${900100 + i}`, location: { name: j.place }, content: 'About the job' })) })
  : NOT_FOUND())) as unknown as typeof fetch
const LIST = 'https://www.workatastartup.com/jobs/130876'
const usOnly = () => { const { hunt } = aHunt(); hunt.setRules({ titles: ['Engineer'], places: ['United States'], remote: 'only' }); return hunt }

test('a list that says Remote (US) loses to the company\'s own page that says Europe', async () => {
  const got = await onTheirOwn(usOnly(), ashby('voltline', [{ title: 'Senior Software Engineer', location: 'Remote - Europe' }]), { company: 'Voltline', role: 'Senior Software Engineer', url: LIST })
  assert.equal(got?.kind, 'elsewhere'); assert.ok(String(got?.say).includes('Remote - Europe'))
})
test('the same job in a place they can work is found, with its own link', async () => {
  const got = await onTheirOwn(usOnly(), ashby('voltline', [{ title: 'Senior Software Engineer', location: 'United States' }]), { company: 'Voltline', role: 'senior software engineer', url: LIST })
  assert.equal(got?.kind, 'same'); assert.ok(String(got?.say).includes('https://jobs.ashbyhq.com/voltline/'))
})
test('when one title is open in two places, the one they can work in counts', async () => {
  const got = await onTheirOwn(usOnly(), ashby('voltline', [{ title: 'Product Engineer', location: 'Remote - Europe' }, { title: 'Product Engineer', location: 'United States' }]), { company: 'Voltline', role: 'Product Engineer', url: LIST })
  assert.equal(got?.kind, 'same')
})
test('a job their own page doesn\'t have may be filled, and the closest one there is named', async () => {
  const got = await onTheirOwn(usOnly(), greenhouse('voltline', 'Voltline', [{ title: 'Staff Software Engineer, Billing', place: 'Remote, US' }]), { company: 'Voltline', role: 'Senior Software Engineer, Billing', url: LIST })
  assert.equal(got?.kind, 'missing'); assert.ok(String(got?.say).startsWith('NOT ON THEIR OWN PAGE')); assert.ok(String(got?.say).includes('may be filled')); assert.ok(String(got?.say).includes('Staff Software Engineer, Billing'))
})
test('a board found only by its name is never called theirs', async () => {
  const got = await onTheirOwn(usOnly(), ashby('pure', [{ title: 'Nurse', location: 'India' }]), { company: 'Pure', role: 'Product Engineer', url: LIST })
  assert.doesNotMatch(String(got?.say), /their own page/i); assert.ok(String(got?.say).includes('Check that it\'s the same company'))
  const other = await onTheirOwn(usOnly(), greenhouse('flex', 'Flex Logistics of Ohio', [{ title: 'Product Engineer', place: 'India' }]), { company: 'Flex', role: 'Product Engineer', url: LIST })
  assert.ok(String(other?.say).includes('Check that it\'s the same company'))
})
test('a company whose name only starts the same is another company, even on a board the hunt already reads', async () => {
  const hunt = usOnly(), { job } = hunt.saveJob({ company: 'Voltline', role: 'Nurse', url: 'https://jobs.ashbyhq.com/voltline/00000000-0000-4000-8000-000000000000' }, 'agent')
  hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }); assert.equal(follow(hunt, 'applied'), 1)
  const get = ashby('voltline', [{ title: 'Nurse', location: 'United States' }]), say = async (company: string) => String((await onTheirOwn(hunt, get, { company, role: 'Product Engineer', url: LIST }))?.say)
  assert.ok((await say('Voltline, Inc.')).startsWith('NOT ON THEIR OWN PAGE'))
  const other = await say('Voltline Technologies LLC'); assert.doesNotMatch(other, /their own page/i); assert.ok(other.includes('Check that it\'s the same company'))
})
test('a link to the employer\'s own site or board is never second-hand, and nothing is asked', async () => {
  assert.equal(secondHand('https://jobs.ashbyhq.com/voltline/00000000-0000-4000-8000-000000000000', 'Voltline'), false)
  assert.equal(secondHand('https://careers.voltline.com/jobs/12', 'Voltline, Inc.'), false)
  assert.equal(secondHand(LIST, 'Voltline'), true)
  let asked = 0
  assert.equal(await onTheirOwn(usOnly(), (async () => { asked++; return NOT_FOUND() }) as unknown as typeof fetch, { company: 'Voltline', role: 'Engineer', url: 'https://careers.voltline.com/jobs/12' }), null)
  assert.equal(asked, 0)
})
test('saving a job off a list says so at once, and keeps the posting\'s text from their own page', async () => {
  const hunt = usOnly(), away = await callerOf(hunt, 'save_jobs', ashby('voltline', [{ title: 'Senior Software Engineer', location: 'Remote - Europe' }]))
  assert.ok(String(await away({ jobs: [{ company: 'Voltline', role: 'Senior Software Engineer', url: LIST }] })).includes('SAYS ANOTHER PLACE: Remote - Europe'))
  const same = await callerOf(hunt, 'save_jobs', ashby('brightwell', [{ title: 'Product Engineer', location: 'United States', text: 'You will build the dashboard at Brightwell.' }]))
  assert.equal(String(await same({ jobs: [{ company: 'Brightwell', role: 'Product Engineer', url: 'https://news.ycombinator.com/item?id=1' }] })).includes('couldn\'t be read'), false)
  assert.equal(hunt.jobs({ text: 'Brightwell', limit: 5 }).rows[0]!.description, 'You will build the dashboard at Brightwell.')
})
test('the check before applying stops to ask when their own page says another place', async () => {
  const check = await callerOf(usOnly(), 'check_before_applying', ashby('voltline', [{ title: 'Senior Software Engineer', location: 'Remote - Europe', text: 'About Voltline' }]))
  const said = await check({ company: 'Voltline', role: 'Senior Software Engineer', url: LIST })
  assert.ok(String(said).startsWith('ASK')); assert.ok(String(said).includes('Remote - Europe'))
  const guess = await callerOf(usOnly(), 'check_before_applying', ashby('voltline', [{ title: 'Senior Software Engineer', location: 'Remote - Europe' }]))
  assert.ok((await guess({ company: 'Voltline', role: 'Senior Software Engineer', url: LIST })).startsWith('GO'), 'a board guessed from the name decides nothing')
})
test('their postings naming the company makes the board theirs, and a title with a place after it is the same job', async () => {
  const get = ashby('voltline', [{ title: 'Senior Software Engineer (EU)', location: 'Europe', text: 'About Voltline' }, { title: 'Senior Software Engineer (North America)', location: 'Remote - US', text: 'At Voltline we build' }])
  const got = await onTheirOwn(usOnly(), get, { company: 'Voltline', role: 'Senior Software Engineer', url: LIST })
  assert.equal(got?.kind, 'same'); assert.ok(got.say.startsWith('Their own page has it too, as Senior Software Engineer (North America)'))
})
test('a plain Remote among the places is a place to work from, unless the others are only other countries', () => {
  const { hunt } = aHunt(), at = (place: string, remote: boolean | null = true) => fits(hunt, { key: 'x', company: 'Acme', role: 'Product Engineer', url: 'https://x.test', place, remote, posted: null, pay: null, text: null }).ok
  hunt.setRules({ places: ['United States', 'Utah'], remote: 'only' })
  for (const yes of ['San Francisco / Remote', 'San Francisco (HQ) / New York / Remote', 'NYC / remote', 'San Mateo, CA / REMOTE', 'Remote or New York, NY', 'Remote / Remote', 'United Kingdom / Global', 'Remote / Canada / United States']) assert.equal(at(yes), true, yes)
  for (const no of ['Remote / Europe / Switzerland / United Kingdom', 'Remote / Canada / EMEA', 'San Francisco / New York', 'Remote - Europe', 'India']) assert.equal(at(no), false, no)
})
