import assert from 'node:assert/strict'
import { test } from 'node:test'
import { offerOf } from '../src/offer.ts'
import { aHunt } from './helpers.ts'

const save = (hunt: ReturnType<typeof aHunt>['hunt'], company: string) => hunt.saveJob({ company, role: 'Electrician' }, 'agent').job.id
test('an offer keeps its terms, and a better one changes only what is new', () => {
  const { hunt } = aHunt(), id = save(hunt, 'Gaylor')
  hunt.log({ job_id: id, kind: 'offer', text: 'Rick offered it on the spot', who: 'agent', offer: { pay: '$36 an hour', starts: '2026-03-16', answer_by: '2026-03-10' } })
  hunt.log({ job_id: id, kind: 'offer', text: 'He went to $38', who: 'agent', offer: { pay: '$38 an hour' } })
  assert.deepEqual(hunt.offers().map(offerOf), [{ pay: '$38 an hour', starts: '2026-03-16', answer_by: '2026-03-10', rest: null }])
  assert.throws(() => hunt.log({ job_id: id, kind: 'offer', text: 'x', who: 'agent', offer: { answer_by: 'Wednesday' } }), /answer_by is a day/)
  assert.throws(() => hunt.log({ job_id: id, kind: 'note', text: 'x', who: 'agent', offer: { pay: '$1' } }), /kind offer/)
})
test('taking a job stops the applying and names who is still expecting them, until they apply again', () => {
  const { hunt, clock } = aHunt(), [took, talking, silent, next] = ['Gaylor', 'Watson', 'Duke', 'Pike'].map(c => save(hunt, c)) as [number, number, number, number]
  hunt.log({ job_id: silent, kind: 'applied', text: 'Thanks for applying', who: 'agent' }); hunt.log({ job_id: talking, kind: 'interviewed', text: 'A walkthrough', who: 'agent' })
  hunt.log({ job_id: took, kind: 'offer', text: 'An offer', who: 'agent' }); assert.equal(hunt.took(), null)
  const yes = hunt.log({ job_id: took, kind: 'accepted', text: 'You took the job', who: 'you' })
  assert.equal(hunt.took()!.job.id, took); assert.deepEqual(hunt.took()!.others.map(j => j.id), [talking]); assert.deepEqual(hunt.offers(), [])
  const check = hunt.check({ company: 'Acme', role: 'Electrician' }); assert.equal(check.verdict, 'stop'); assert.match(check.reasons.join(' '), /took a job at Gaylor/)
  clock.now = '2026-03-05T16:00:00.000Z'; hunt.log({ job_id: next, kind: 'applied', text: 'Thanks for applying', who: 'you' }); assert.equal(hunt.took(), null)
  hunt.takeBack(yes.event, 'you'); assert.equal(hunt.job(took).stage, 'offer')
})
