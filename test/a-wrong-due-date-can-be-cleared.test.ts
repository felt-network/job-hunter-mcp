import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aHunt } from './helpers.ts'

test('a due date nobody set can be cleared, and leaving it out keeps the one that was set. 2026-12-22: an agent\'s own target showed as the employer\'s deadline', () => {
  const { hunt } = aHunt()
  const { job } = hunt.saveJob({ company: 'Lattice', role: 'Staff AI Product Manager' }, 'agent')
  const first = hunt.addTask({ job_id: job.id, what: 'Record the 2-minute agent video', due: '2026-03-04T23:59' })
  assert.ok(first.due)
  assert.ok(hunt.addTask({ job_id: job.id, what: 'Record the 2-minute agent video' }).due, 'no due given keeps the one that was set')
  const cleared = hunt.addTask({ job_id: job.id, what: 'Record the 2-minute agent video', due: 'none' })
  assert.equal(cleared.id, first.id)
  assert.equal(cleared.due, null)
})
