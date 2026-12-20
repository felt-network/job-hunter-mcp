import assert from 'node:assert/strict'
import { test } from 'node:test'
import { saidOnResume } from '../src/gaps.ts'
import { needsOf } from '../src/hunt.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const RESUME = `Dana Reed
Built order tracking in React and Node.js. Terraform came later.
Skills
Cloud: AWS (Lambda, S3), Docker, Terraform
Warehouse: OSHA 10, Raymond reach truck, Microsoft Excel
Planned our Go-to-market work
Software Engineer, Alder, May 2021 to present`
const gap = (ask: string) => ({ ask, have: null, must: false }), names = (ask: string) => saidOnResume([gap(ask)], RESUME).flatMap(x => x.names)

test('a gap that names something on their resume is caught, with just the part they have', () => {
  assert.deepEqual(names('Go, Temporal, Terraform'), ['Terraform'])
  assert.deepEqual(names('Docker, Kubernetes, CI/CD'), ['Docker'])
  assert.deepEqual(names('Node.js or Deno'), ['Node.js'])
  assert.deepEqual(names('OSHA 30 and a Crown forklift'), ['OSHA'])
})
test('words that only look alike are left alone', () => {
  for (const ask of ['React Native', 'Software for clinical work', 'Built a design system', 'Microsoft Azure', 'Can start in May', 'On-call', 'Lifting 50 pounds', 'Go']) assert.deepEqual(names(ask), [], ask)
})
test('a need they have something for is never in it', () => {
  assert.deepEqual(saidOnResume([{ ask: 'Terraform', have: 'At Alder', must: true }], RESUME), [])
})

test('saving a job with such a gap keeps it and says where to look, and the split list is quiet', async () => {
  const { hunt } = aHunt(), save = await callerOf(hunt, 'save_jobs'); hunt.saveResume(RESUME, 'you')
  const job = (needs: object[]) => ({ company: 'Birch', role: 'Engineer', fit: 'good', fit_why: 'Same stack, no Go.', needs })
  const said = await save({ jobs: [job([{ ask: '5+ years', have: null, must: true }, { ask: 'Go, Temporal, Terraform', have: null, must: false }])] })
  assert.match(said, /saved #1 Birch[\s\S]*THEIR RESUME NAMES Terraform, and "Go, Temporal, Terraform" is marked as something they don't have\. Read where/)
  assert.equal(needsOf(hunt.job(1)).length, 2)
  const split = await save({ jobs: [{ id: 1, needs: [{ ask: '5+ years', have: null, must: true }, { ask: 'Terraform', have: 'Listed under Cloud', must: false }, { ask: 'Go, Temporal', have: null, must: false }] }] })
  assert.doesNotMatch(split, /THEIR RESUME NAMES/)
  assert.deepEqual(needsOf(hunt.job(1)).filter(n => !n.have).map(n => n.ask), ['5+ years', 'Go, Temporal'])
})
