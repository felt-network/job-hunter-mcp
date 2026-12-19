import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exportJson, importData } from '../src/import.ts'
import { aHunt } from './helpers.ts'

const talking = (hunt: ReturnType<typeof aHunt>['hunt'], company: string, at: string) => {
  const { job } = hunt.saveJob({ company, role: 'Welder' }, 'agent')
  hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying', who: 'agent', at: '2026-02-01T09:00' })
  hunt.log({ job_id: job.id, kind: 'reply', text: 'Can you talk on Tuesday?', person: 'Clover', who: 'agent', at })
  return job.id
}
test('somebody who wrote last is never called silent: the person is asked whether they answered', () => {
  const { hunt } = aHunt(), id = talking(hunt, 'Acme', '2026-02-02T09:00')
  assert.deepEqual(hunt.unsettled().map(e => [e.job.company, e.text]), [['Acme', 'Can you talk on Tuesday?']])
  assert.throws(() => hunt.nudge(id, true), /wrote last, so it's your turn/)
  hunt.settleReply(hunt.unsettled()[0]!.id, 'waiting', 'you')
  assert.deepEqual([hunt.unsettled().length, hunt.owedReplies().map(o => o.job.id)], [0, [id]])
  assert.throws(() => hunt.nudge(id, true), /your turn/)
})
test('saying it was answered makes it their turn, and saying it needed nothing ends the question', () => {
  const { hunt, clock } = aHunt(), a = talking(hunt, 'Acme', '2026-02-02T09:00'), b = talking(hunt, 'Bolt', '2026-02-03T09:00')
  for (const e of hunt.unsettled()) hunt.settleReply(e.id, e.job.id === a ? 'answered' : 'nothing', 'you')
  assert.deepEqual([hunt.unsettled(), hunt.owedReplies()], [[], []])
  clock.now = new Date(new Date(clock.now).getTime() + 60_000).toISOString()
  assert.deepEqual([hunt.nudge(a, true), hunt.nudge(b, true).length], [[a], 2])
})
test('only their last message is asked about, and a call since then settles it', () => {
  const { hunt } = aHunt(), id = talking(hunt, 'Acme', '2026-02-02T09:00')
  hunt.log({ job_id: id, kind: 'reply', text: 'Still there?', who: 'agent', at: '2026-02-05T09:00' })
  assert.deepEqual(hunt.unsettled().map(e => e.text), ['Still there?'])
  hunt.log({ job_id: id, kind: 'interviewed', text: 'We talked', who: 'you', at: '2026-02-06T09:00' })
  assert.deepEqual(hunt.unsettled(), [])
})
test('what was settled stays settled in an export', () => {
  const one = aHunt().hunt, two = aHunt().hunt
  talking(one, 'Acme', '2026-02-02T09:00'); talking(one, 'Bolt', '2026-02-03T09:00')
  one.settleReply(one.unsettled().find(e => e.job.company === 'Bolt')!.id, 'nothing', 'you')
  importData(two, JSON.parse(JSON.stringify(exportJson(one))))
  assert.deepEqual(two.unsettled().map(e => e.job.company), ['Acme'])
})
test('a conversation written down late is as old as its last word, not as the day it was saved', () => {
  const { hunt, clock } = aHunt(), id = talking(hunt, 'Acme', '2026-02-02T09:00')
  hunt.log({ job_id: id, kind: 'answered', text: 'Booked it', who: 'agent', at: '2026-02-02T10:00' })
  assert.equal(hunt.job(id).last_at, hunt.jobEvents(id).find(e => e.kind === 'answered')!.at)
  clock.now = '2026-03-01T12:00:00.000Z'
  hunt.log({ job_id: id, kind: 'note', text: 'Looked them up', who: 'you' })
  assert.equal(hunt.job(id).last_at, hunt.jobEvents(id).find(e => e.kind === 'answered')!.at)
  const { job } = hunt.saveJob({ company: 'Bolt', role: 'Welder' }, 'agent')
  assert.equal(hunt.job(job.id).last_at, job.added_at)
})
test('an import dates each conversation by its last word too', () => {
  const one = aHunt().hunt, two = aHunt().hunt, id = talking(one, 'Acme', '2026-02-02T09:00')
  one.log({ job_id: id, kind: 'note', text: 'Looked them up', who: 'you' })
  importData(two, JSON.parse(JSON.stringify(exportJson(one))))
  assert.equal(two.allJobs()[0]!.last_at, one.jobEvents(id).find(e => e.kind === 'reply')!.at)
})
