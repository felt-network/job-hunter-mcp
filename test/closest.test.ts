import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catches, placeOf } from '../src/text.ts'
import { addBoards, linkOf, scan } from '../src/boards.ts'
import { closeness } from '../src/closest.ts'
import { aHunt, answerWith } from './helpers.ts'

const NURSE = 'Registered nurse, nine years. ICU at a county hospital: ventilators, continuous renal replacement, post-op hearts. Charge nurse on nights. BLS, ACLS, CCRN.'
const JOBS = [
  ['School Nurse', 'Care for children during the school day. Keep immunization records. Teach hand washing to the younger classes.'],
  ['Nurse, Cardiac ICU', 'Nights. Ventilators and continuous renal replacement daily. CCRN preferred, ACLS required.'],
  ['Nurse, Med Surg', 'Days. ACLS within six months. Discharge teaching on a busy floor.'],
  ['Aesthetics Nurse', 'Inject fillers at our spa. Sell skin care packages to our members.'],
] as const
const board = { 'boards/mercy': { jobs: JOBS.map(([title, text], id) => ({ id, title, absolute_url: `https://job-boards.greenhouse.io/mercy/jobs/${id}`, location: { name: 'Remote' }, content: `<p>Mercy is a place where neighbors look after neighbors.</p><p>${text}</p>` })) } }

test('with a resume, a scan starts with the jobs that ask for what it has', async () => {
  const { hunt } = aHunt(), get = answerWith(board)
  hunt.setRules({ titles: ['Nurse'] }); hunt.saveResume(NURSE, 'you')
  await addBoards(hunt, ['greenhouse/mercy'], get)
  const r = await scan(hunt, { limit: 10 }, get)
  assert.equal(r.by_resume, true)
  assert.deepEqual(r.found.map(f => f.role).slice(0, 2), ['Nurse, Cardiac ICU', 'Nurse, Med Surg'])
})
test('without one, it keeps the order of their titles and the newest first', async () => {
  const { hunt } = aHunt(), get = answerWith(board)
  hunt.setRules({ titles: ['Nurse'] }); await addBoards(hunt, ['greenhouse/mercy'], get)
  assert.equal((await scan(hunt, { limit: 10 }, get)).by_resume, false)
})
test('a tracking link, an endless word and a company\'s stock paragraph count for nothing, and take no time', () => {
  const job = (key: string, text: string | null, company = key) => ({ key, company, text }), stock = 'We use ventilators as a metaphor.'
  const plain = [job('a', 'Ventilators on nights.'), job('b', 'Payroll and filing.'), job('c', 'Ventilators and filing.'), job('d', 'Payroll on nights.')]
  const m = closeness('Ventilators, nights.', [...plain, job('e', `Payroll. https://x.test/?a=${'Zq9.'.repeat(400)}`), job('f', null)], []), t = Date.now()
  assert.ok(m.get('a')! > m.get('c')! && m.get('c')! > m.get('b')!); assert.equal(m.has('f'), false)
  closeness('Nights.', [job('long', 'x@'.repeat(60_000))], []); assert.ok(Date.now() - t < 1000)
  const many = closeness('Ventilators.', [...plain, ...[1, 2, 3, 4, 5, 6].map(n => job(`s${n}`, `${stock} Job number ${'filing payroll desk phone mail badge'.split(' ')[n - 1]}.`, 'Stock'))], [])
  assert.equal(many.get('s1'), 0)
})
test('the shift is quoted, the night one beside the day one, and a wish for flexible hours too', () => {
  assert.deepEqual(catches('Available Shifts:\n- Day Shift: 4:00 AM - 4:00 PM\n- Night Shift: 4:00 PM - 4:00 AM\nGreat team.'), ['Available Shifts: Day Shift: 4:00 AM - 4:00 PM Night Shift: 4:00 PM - 4:00 AM'])
  assert.deepEqual(catches('Order Selector (Days)\nMust be willing to work regular overnight shifts, weekends and holidays.'), ['Must be willing to work regular overnight shifts, weekends and holidays.'])
  assert.deepEqual(catches('Nights of free housing were given. An integration failed overnight. Join our on-call rotation.'), [])
})
test('of two good fits, the one with nothing missing comes first', () => {
  const { hunt } = aHunt(); hunt.setRules({ agent_applies: 'never' })
  const need = (have: string | null) => [{ ask: '1 year in a warehouse', have, must: true }]
  hunt.saveJob({ company: 'Whole', role: 'Loader', fit: 'good', fit_why: 'x', needs: need('9 years') }, 'agent'); hunt.saveJob({ company: 'Gap', role: 'Loader', fit: 'good', fit_why: 'x', needs: need(null) }, 'agent')
  assert.deepEqual(hunt.toDecide().rows.map(j => j.company), ['Whole', 'Gap'])
})

test('a street address opens directions, a number to dial dials, and a number they call you on is only words', () => {
  assert.deepEqual(placeOf('Food warehouse, 2100 N 39th Ave, Phoenix (side door)'), { kind: 'map', href: 'https://www.google.com/maps/search/?api=1&query=Food%20warehouse%2C%202100%20N%2039th%20Ave%2C%20Phoenix' })
  assert.deepEqual(placeOf('Dial in: (602) 555-0188'), { kind: 'phone', href: 'tel:6025550188' })
  for (const t of ['They call you at 602-555-0188', 'By phone', 'Front desk, 2 people', 'Warehouse on 39th Ave (get the exact address from Ann)', 'Zoom 845 5512 2231 77']) assert.deepEqual(placeOf(t), { kind: 'words' }, t)
  assert.deepEqual(placeOf('https://meet.example.com/x'), { kind: 'link' })
})
test('a posting open for years comes after a fresh one that fits less well, and its number leads back to it', async () => {
  const { hunt } = aHunt(), [a, b, ...rest] = board['boards/mercy'].jobs, get = answerWith({ 'boards/mercy': { jobs: [a, { ...b, first_published: '2021-08-11T00:00:00Z' }, ...rest] } })
  hunt.setRules({ titles: ['Nurse'], per_company: 9 }); hunt.saveResume(NURSE, 'you'); await addBoards(hunt, ['greenhouse/mercy'], get)
  const { found } = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual([found[0]!.role, found.at(-1)!.role], ['Nurse, Med Surg', 'Nurse, Cardiac ICU'])
  assert.equal(linkOf(hunt, found.at(-1)!.no), 'https://job-boards.greenhouse.io/mercy/jobs/1')
  assert.throws(() => linkOf(hunt, 9999), /shown as 9999/)
})
test('one employer under two names is one employer when the job board is the same', async () => {
  const { hunt } = aHunt(), [a] = board['boards/mercy'].jobs, get = answerWith({ 'boards/mercy': { name: 'Mercy', jobs: [a] } }), url = (n: number) => `https://job-boards.greenhouse.io/mercy/jobs/${n}`
  hunt.setRules({ titles: ['Nurse'], per_company: 2 }); const { id } = hunt.saveJob({ company: 'Mercy Health', role: 'Float Nurse', url: url(90) }, 'agent').job
  hunt.log({ job_id: id, kind: 'applied', text: 'Thank you for applying', who: 'agent' })
  assert.match(hunt.check({ company: 'Mercy', role: 'School Nurse', url: url(0) }).reasons.join(), /Already applied to Mercy Health once/)
  assert.equal(hunt.check({ company: 'Northside Mercy', role: 'School Nurse', url: 'https://job-boards.greenhouse.io/other/jobs/1' }).reasons.length, 0)
  await addBoards(hunt, ['greenhouse/mercy'], get); const { found, tried } = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual([found[0]!.company, tried], ['Mercy Health', 1])
  assert.equal(hunt.knownAs('Staffing Partner', url(5)), 'Staffing Partner')
  assert.match(hunt.check({ company: 'Mercy', role: 'School Nurse', url: 'https://mercy.example/jobs/1' }).reasons.join(), /under another name: Mercy Health, Float Nurse/)
})
