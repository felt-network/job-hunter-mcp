import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addBoards, scan } from '../src/boards.ts'
import { shutsOut, stateOf } from '../src/states.ts'
import { aHunt, answerWith } from './helpers.ts'

const out = (text: string, ...states: string[]) => states.filter(s => shutsOut(text, s) !== null)

test('a posting that lists where it hires shuts out everyone else', () => {
  assert.deepEqual(out('Remote from home if you reside in one of the following states - CA, CO, *IL, KS, and WA. We have offices in Austin, TX.', 'CA', 'IL', 'UT', 'TX'), ['UT'])
  assert.deepEqual(out('Muon is able to hire in the following states:\n\nAL, AZ, VA, WA', 'AL', 'VA', 'UT'), ['UT'])
  assert.deepEqual(out('Currently, Entrata hires in Arizona, Idaho, Utah, West Virginia and Ohio.', 'UT', 'WV', 'VA', 'CA'), ['VA', 'CA'])
})
test('a posting that lists where it does not hire shuts out only those', () => {
  assert.deepEqual(out('We are not considering candidates residing in the following states: Alaska (AK), Iowa (IA), and South Dakota (SD).', 'AK', 'SD', 'UT'), ['AK', 'SD'])
  assert.deepEqual(out('This role will be remote, but is not eligible to be hired in CT, NJ, NY or the surrounding areas of San Francisco, CA or San Jose, CA', 'NY', 'CA', 'UT'), ['NY'])
  assert.deepEqual(out('Open to candidates residing in the US except SF Bay Metro (CA), NYC Metro (NY), and Washington DC Metro.', 'CA', 'NY', 'WA', 'UT'), [])
})
test('pay lines, offices and moving help say nothing about where a person may live', () => {
  for (const t of ['Base salary hiring range for roles based in California, Colorado, New Jersey, or Washington', 'USA base pay range (CA, WA, NY, NJ, CT) per year: $195,000 - $255,000', 'Relocation assistance may be provided to qualified candidates to the following locations: Folsom, CA; Reno, NV; or Huntsville, AL.', 'Please note the salary range applies only to candidates residing in California, Colorado and Vermont.', 'This role is open to candidates outside of California, Colorado and Washington State. The information below is for them.', 'Our team works across Texas, Ohio and Utah.']) assert.deepEqual(out(t, 'UT', 'TX', 'ME'), [], t)
})
test('a scan leaves those out once it knows where the person lives', async () => {
  const { hunt } = aHunt(), job = (id: number, title: string, content: string) => ({ id, title, absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${id}`, location: { name: 'Remote' }, content })
  const get = answerWith({ 'boards/acme': { jobs: [job(1, 'Product Engineer', 'Reside in one of the following states: CA, CO or TX.'), job(2, 'Product Engineer, Growth', 'Anywhere in the US.')] } })
  hunt.setRules({ titles: ['Product Engineer'] }); await addBoards(hunt, ['greenhouse/acme'], get)
  hunt.saveAnswer({ question: 'City and state', answer: 'Provo, Utah', said_by: 'you' })
  const r = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual([r.found.map(f => f.role), r.left_out], [['Product Engineer, Growth'], { 'not hiring in UT': 1 }])
  assert.deepEqual([stateOf('Washington, DC'), stateOf('Utah'), stateOf('Toronto, Canada')], ['DC', 'UT', null])
})
