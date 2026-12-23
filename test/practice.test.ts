import assert from 'node:assert/strict'
import { test } from 'node:test'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const NOTES = 'Who they are:\n- A shop that makes maps\nThey will likely ask:\n- Tell me about yourself: ten years of maps, and now a shop of my own.', CARDS = `${NOTES}\nPractice:\nQ: What pay are you after?\n- "What have you set aside for it?"`
const NOTHING = /NOTHING IN THEM TO SAY OUT LOUD/

async function tools(hunt: ReturnType<typeof aHunt>['hunt']) {
  const book = await callerOf(hunt, 'book'), today = await callerOf(hunt, 'today')
  return { book, today: () => today({}), times: await callerOf(hunt, 'times') }
}

test('a recruiter\'s call with notes to read and nothing to say is named when they are saved and again in today, until there is practice', async () => {
  const { hunt } = aHunt(), { book, today } = await tools(hunt), job_id = hunt.saveJob({ company: 'Acme', role: 'Mapper' }, 'agent').job.id
  assert.match(await book({ job_id, title: 'Acme, intro call', starts: '2026-03-05T15:00', kind: 'call', with_whom: 'Ana, recruiter', link: 'They call', said: 'yes', prep: NOTES }), NOTHING)
  assert.match(await today(), /NOTES WITH NOTHING IN THEM TO SAY OUT LOUD[^]*meeting #1, Acme, intro call/)
  assert.match(await book({ id: 1, prep: NOTES }), NOTHING)
  assert.doesNotMatch(await book({ id: 1, prep: CARDS }), NOTHING); assert.doesNotMatch(await today(), NOTHING)
})
test('someone who could pick a time any moment counts, because the call may come before anything is booked', async () => {
  const { hunt } = aHunt(), { book, today, times } = await tools(hunt), job_id = hunt.saveJob({ company: 'Acme', role: 'Mapper' }, 'agent').job.id
  await times({ op: 'hold', person: 'Ana', job_id, starts: ['2026-03-06T11:00'] }); assert.equal(hunt.holds().length, 1)
  assert.match(await book({ job_id, prep: NOTES }), NOTHING); assert.match(await today(), /SAY OUT LOUD[^]*Acme, who could pick a time any moment/)
  assert.doesNotMatch(await book({ job_id, prep: CARDS }), NOTHING); assert.doesNotMatch(await today(), NOTHING)
})
test('a company nobody has heard from gets its notes kept and no more work, until someone there writes', async () => {
  const { hunt } = aHunt(), { book } = await tools(hunt), job_id = hunt.saveJob({ company: 'Acme', role: 'Mapper' }, 'agent').job.id, facts = 'Pay: the top of their range.'
  hunt.log({ job_id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }); hunt.log({ job_id, kind: 'receipt', text: 'We got your application!', who: 'agent' })
  const early = await book({ job_id, prep: facts })
  assert.match(early, /No person at Acme has written back yet[^]*log it as a reply, and save the notes again/); assert.doesNotMatch(early, /OPENER|SAY OUT LOUD/)
  hunt.log({ job_id, kind: 'reply', text: 'Can we talk this week?', who: 'agent' })
  const now = await book({ job_id, prep: facts })
  assert.match(now, /NO OPENER/); assert.match(now, NOTHING); assert.doesNotMatch(now, /enough for now/)
  hunt.log({ job_id, kind: 'rejected', text: 'We went another way.', who: 'agent' })
  assert.doesNotMatch(await book({ job_id, prep: facts }), /written back yet|OPENER|SAY OUT LOUD/)
})
test('a written test has nothing to say out loud, so nobody asks for practice', async () => {
  const { hunt } = aHunt(), { book, today } = await tools(hunt), job_id = hunt.saveJob({ company: 'Acme', role: 'Mapper' }, 'agent').job.id
  assert.doesNotMatch(await book({ job_id, title: 'Acme, coding test', starts: '2026-03-05T15:00', kind: 'assessment', link: 'https://example.com/t', said: 'yes', prep: NOTES }), NOTHING)
  assert.equal(hunt.jobMeetings(job_id).length, 1)
  assert.doesNotMatch(await today(), NOTHING)
})
test('a recorded interview is named in today, and a form to fill in is not', async () => {
  const { hunt } = aHunt(), { book, today } = await tools(hunt), job_id = hunt.saveJob({ company: 'Acme', role: 'Mapper' }, 'agent').job.id
  const [talk, form] = ['Record the video interview', 'Fill in the tax form'].map(what => hunt.addTask({ job_id, what }).id)
  assert.match(await book({ task: talk, prep: NOTES }), NOTHING); assert.doesNotMatch(await book({ task: form, prep: 'Bring last year\'s.' }), NOTHING)
  assert.match(await today(), /SAY OUT LOUD[^]*Record the video interview for Acme/); assert.doesNotMatch(await today(), /- task #\d+, Fill in the tax form/)
})
test('the note that asks for practice says how a question is written, so notes with numbered questions are not refused twice. 2026-12-22: the Neighbor notes were', async () => {
  const { hunt } = aHunt(), { book } = await tools(hunt), job_id = hunt.saveJob({ company: 'Acme', role: 'Mapper' }, 'agent').job.id
  const numbered = `${NOTES}\nPractice:\n1. What pay are you after?\n   The top of their range.`
  const said = await book({ job_id, title: 'Acme, intro call', starts: '2026-03-05T15:00', kind: 'call', with_whom: 'Ana, recruiter', link: 'They call', said: 'yes', prep: numbered })
  assert.match(said, NOTHING); assert.match(said, /starting "Q: "/)
  assert.doesNotMatch(await book({ id: 1, prep: CARDS }), NOTHING)
})
