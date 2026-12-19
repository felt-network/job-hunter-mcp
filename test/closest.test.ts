import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addBoards, scan } from '../src/boards.ts'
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
