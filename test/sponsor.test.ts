import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sponsors } from '../src/sponsor.ts'
import { aHunt, ASHBY } from './helpers.ts'

const SAYS: [string, 'yes' | 'no' | 'maybe' | null, ('yes' | 'no' | 'maybe' | null)?][] = [
  ['Visa sponsorship: We do sponsor visas! However, we aren\'t able to sponsor visas for every role.', 'yes'],
  ['We currently support H-1B transfers for candidates already in H-1B status in the U.S., but are not able to sponsor new H-1B visas at this time.', 'yes', 'no'],
  ['Acme will consider sponsoring a new qualified applicant for employment authorization for this position.', 'maybe'],
  ['Sponsorship for engineering roles is not guaranteed, but is based on the business needs for that role.', 'maybe'],
  ['Please note we are unable to sponsor or take over sponsorship of an employment visa at this time.', 'no'],
  ['Work authorization that doesn’t require visa sponsorship, now or in the future', 'no'],
  ['Must be a U.S. citizen and able to obtain a clearance.', 'no'],
  ['CPT is accepted; visa sponsorship is unavailable', 'no'],
  ['You can secure sponsorship from VPs and hold the field to a standard without a reporting line.', null],
  ['Hands-on experience with card network rules (Visa, Mastercard), not just theory.', null],
  ['We consider all applicants without regard to citizenship status, national origin or disability.', null],
  ['Coordinate travel, including visas. No two days are the same.', null],
]
test('what a posting says about sponsoring a visa is read the way it was meant', () => {
  for (const [line, moving, first] of SAYS) {
    assert.equal(sponsors(`About us.\n- ${line}\nApply today.`, 'transfer')?.says ?? null, moving, line)
    if (first !== undefined) assert.equal(sponsors(line, 'new')?.says ?? null, first, line)
  }
})
test('a job that refuses a visa is stopped only for someone who needs one', () => {
  const { hunt } = aHunt(), job = { company: 'Acme', role: 'Product Engineer', url: ASHBY }, stops = () => hunt.check(job).reasons.filter(r => /sponsor/.test(r))
  hunt.saveJob({ ...job, description: 'This position is NOT eligible for visa sponsorship.' }, 'agent')
  assert.deepEqual([hunt.check(job).verdict, stops()], ['go', []])
  hunt.setRules({ needs_sponsor: 'transfer' })
  assert.equal(hunt.check(job).verdict, 'stop'); assert.match(stops()[0]!, /NOT eligible/)
})
