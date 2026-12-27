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
test('the day they said they would answer is kept, nobody is nudged before it, and it is said when it passes', () => {
  const { hunt, clock } = aHunt(), { job } = hunt.saveJob({ company: 'Acme', role: 'Welder' }, 'agent')
  hunt.log({ job_id: job.id, kind: 'applied', text: 'Thanks for applying', who: 'agent' })
  hunt.log({ job_id: job.id, kind: 'interviewed', text: 'Half an hour by phone', person: 'Dana', asked: 'Why are you leaving?', hear_by: '2026-03-06', who: 'agent' })
  assert.throws(() => hunt.log({ job_id: job.id, kind: 'interviewed', text: 'Again', hear_by: '2026-01-06', who: 'agent' }), /before they said it/)
  assert.deepEqual([hunt.job(job.id).hear_by, hunt.brokenWord().length], ['2026-03-06', 0])
  hunt.log({ job_id: job.id, kind: 'answered', text: 'Sent a thank-you', who: 'you' })
  hunt.log({ job_id: job.id, kind: 'reply', text: 'An older email, found late', at: '2026-03-01T09:00', needs_reply: false, who: 'agent' })
  clock.now = '2026-03-07T18:00:00.000Z'
  assert.deepEqual(hunt.brokenWord().map(b => [b.job.company, b.person]), [['Acme', 'Dana']])
  hunt.log({ job_id: job.id, kind: 'follow_up', text: 'Asked where things stand', who: 'agent' })
  assert.deepEqual([hunt.job(job.id).hear_by, hunt.brokenWord().length], [null, 0])
})
test('a call nobody booked is kept like a booked one, with what they asked, and goes when it is taken back', () => {
  const { hunt } = aHunt(), { job } = hunt.saveJob({ company: 'Acme', role: 'Welder' }, 'agent')
  const { event } = hunt.log({ job_id: job.id, kind: 'interviewed', text: 'She called back', person: 'Dana', asked: 'Why are you leaving?', who: 'agent' })
  assert.deepEqual(hunt.asked().map(a => [a.company, a.asked]), [['Acme', 'Why are you leaving?']])
  assert.deepEqual(hunt.jobMeetings(job.id).map(m => [m.title, m.state, m.with_whom]), [['Acme, call', 'done', 'Dana']])
  assert.deepEqual([hunt.unfinishedMeetings().length, hunt.pendingForCalendar().length], [0, 0])
  hunt.takeBack(event, 'you')
  assert.equal(hunt.jobMeetings(job.id).length, 0)
})
test('saying a booked interview happened finishes that meeting instead of making a second one', () => {
  const { hunt, clock } = aHunt(), { job } = hunt.saveJob({ company: 'Acme', role: 'Welder' }, 'agent')
  hunt.book({ title: 'Acme, first call', starts: '2026-03-05T11:00', minutes: 30, who: 'agent', job_id: job.id })
  clock.now = '2026-03-06T00:00:00.000Z'
  hunt.log({ job_id: job.id, kind: 'interviewed', text: 'Went well', asked: 'Shifts?', hear_by: '2026-03-09', who: 'agent' })
  assert.deepEqual(hunt.jobMeetings(job.id).map(m => [m.title, m.state, m.asked]), [['Acme, first call', 'done', 'Shifts?']])
  assert.deepEqual([hunt.job(job.id).hear_by, hunt.jobEvents(job.id).filter(e => e.kind === 'interviewed').length], ['2026-03-09', 1])
})
test('what has been happening says when a no came after a talk, and leaves notes on the job', () => {
  const { hunt } = aHunt(), [a, b] = ['Acme', 'Beta'].map(company => hunt.saveJob({ company, role: 'Engineer' }, 'agent').job.id)
  for (const job_id of [a!, b!]) hunt.log({ job_id, kind: 'applied', text: 'Thank you for applying.', at: '2026-03-01T09:00', who: 'agent' })
  hunt.log({ job_id: a!, kind: 'interviewed', text: 'You talked', at: '2026-03-02T09:00', who: 'agent' })
  hunt.log({ job_id: a!, kind: 'note', text: 'A note', who: 'agent' })
  for (const job_id of [a!, b!]) hunt.log({ job_id, kind: 'rejected', text: 'Not this time', at: '2026-03-03T09:00', who: 'agent' })
  const r = hunt.recent(50)
  assert.deepEqual(r.filter(e => e.kind === 'rejected').map(e => [e.company, e.got_to]).sort(), [['Acme', 'talked'], ['Beta', 'form']])
  assert.ok(r.every(e => e.kind !== 'note'))
})
test('when they go quiet after your answer it is your turn again: once, and sooner if the times you offered ran out', () => {
  const { hunt, clock } = aHunt(), names = () => hunt.ourTurnAgain().map(t => [t.job.company, t.person, t.lapsed !== null])
  const id = talking(hunt, 'Acme', '2026-03-01T09:00'), other = talking(hunt, 'Bolt', '2026-03-01T09:00')
  clock.now = '2026-03-02T17:00:00.000Z'
  hunt.log({ job_id: id, kind: 'answered', text: 'Offered Wednesday', who: 'agent' }); hunt.log({ job_id: other, kind: 'answered', text: 'Sent the rate', who: 'agent' })
  hunt.offerLoosely({ person: 'Clover', job_id: id, between: [{ from: '2026-03-04T11:00', until: '2026-03-04T12:00' }] })
  assert.deepEqual(names(), [])
  clock.now = '2026-03-05T17:00:00.000Z'; assert.deepEqual(names(), [['Acme', 'Clover', true]])
  clock.now = '2026-03-08T17:00:00.000Z'; assert.deepEqual(names(), [['Acme', 'Clover', true]])
  clock.now = '2026-03-09T17:00:00.000Z'; assert.deepEqual(names(), [['Acme', 'Clover', true], ['Bolt', 'Clover', false]])
  hunt.log({ job_id: id, kind: 'follow_up', text: 'New times', who: 'agent' }); hunt.log({ job_id: other, kind: 'answered', text: 'Any news?', who: 'agent' })
  clock.now = '2026-03-25T17:00:00.000Z'; assert.deepEqual(names(), [])
  hunt.log({ job_id: id, kind: 'reply', text: 'Sorry, still keen', person: 'Clover', who: 'agent' }); clock.now = '2026-03-25T18:00:00.000Z'
  hunt.log({ job_id: id, kind: 'answered', text: 'Any day', who: 'agent' })
  clock.now = '2026-04-01T18:00:00.000Z'; assert.deepEqual(names(), [['Acme', 'Clover', false]])
})
test('after an interview nobody is chased for ten days, a thank-you does not use the turn up, and a missed call is left to the person', () => {
  const { hunt, clock } = aHunt(), names = () => hunt.ourTurnAgain().map(t => t.job.company)
  const met = talking(hunt, 'Acme', '2026-03-01T09:00'), missed = talking(hunt, 'Bolt', '2026-03-01T09:00')
  clock.now = '2026-03-02T17:00:00.000Z'
  hunt.log({ job_id: met, kind: 'interviewed', text: 'Half an hour', person: 'Clover', who: 'agent' })
  hunt.log({ job_id: missed, kind: 'answered', text: 'Wednesday works', who: 'agent' })
  const call = hunt.book({ title: 'Bolt, call', starts: '2026-03-04T11:00', minutes: 30, job_id: missed, who: 'agent' })
  clock.now = '2026-03-02T18:00:00.000Z'; hunt.log({ job_id: met, kind: 'answered', text: 'Thank you', who: 'agent' })
  clock.now = '2026-03-04T20:00:00.000Z'; hunt.finishMeeting(call.id, 'missed', 'Slept in', 'you')
  clock.now = '2026-03-11T17:00:00.000Z'; assert.deepEqual(names(), [])
  clock.now = '2026-03-13T17:00:00.000Z'; assert.deepEqual(names(), ['Acme'])
  hunt.log({ job_id: met, kind: 'follow_up', text: 'Where do things stand?', who: 'agent' })
  clock.now = '2026-04-10T17:00:00.000Z'; assert.deepEqual(names(), [])
})
