import assert from 'node:assert/strict'
import { test } from 'node:test'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const SAID = /THESE SAY THE PERSON SAID SOMETHING/
const NOTES = 'Who they are:\n- A shop that makes maps\nThey may ask about:\n'

async function tools() {
  const { hunt } = aHunt(), job_id = hunt.saveJob({ company: 'Acme', role: 'Mapper' }, 'agent').job.id
  return { hunt, job_id, book: await callerOf(hunt, 'book'), answers: await callerOf(hunt, 'answers'), save_jobs: await callerOf(hunt, 'save_jobs') }
}

test('notes that say the person said something nobody saved from them are named, so the person doesn\'t promise it on a call. 2026-12-22: two sets of notes had them giving up their own company', async () => {
  const { job_id, book, answers } = await tools()
  const notes = `${NOTES}- Your side business: if they ask whether you'd keep it, you've said you'd stop outside work once you start.`
  const first = await book({ job_id, prep: notes })
  assert.match(first, SAID); assert.match(first, /stop outside work once you start/)
  assert.doesNotMatch(first, /from person|save (?:their|the) words/i, 'the note never tells an agent to save words on the person\'s behalf')
  await answers({ op: 'save', question: 'Would you keep your side business?', answer: 'I would stop outside work once I start a full-time job.', from: 'person' })
  assert.doesNotMatch(await book({ job_id, prep: notes }), SAID)
  assert.doesNotMatch(await book({ job_id, prep: `${NOTES}- Your side business: yours to decide before the call. Nothing you've said yet answers it.` }), SAID)
})
test('a line they would say out loud that promises something needs their words behind it too, said or not', async () => {
  const { job_id, book } = await tools()
  const said = await book({ job_id, prep: `${NOTES}Q: Would you keep working on your side business?\n- "My partner and I started it, and I lead the engineering. If I join you, it stops being outside work."` })
  assert.match(said, SAID); assert.match(said, /stops being outside work/)
  assert.doesNotMatch(await book({ job_id, prep: `${NOTES}Q: Would you keep working on your side business?\n- "My partner and I started it, and I lead the engineering."` }), SAID)
})
test('what counts as their words: their own answers and resume, never a box on one form, an agent\'s draft, or a skip phrase tacked on', async () => {
  const { hunt, job_id, book, answers } = await tools()
  hunt.log({ job_id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }); hunt.toldThem(job_id, [{ question: 'Are you able and willing to commute or relocate to Utah for this position?', answer: 'Yes' }])
  assert.match(await book({ job_id, prep: `${NOTES}- The office: you told them you're willing to work on site in Utah every day.` }), SAID)
  await answers({ op: 'save', question: 'How many days in an office?', answer: 'I would work on site in Utah every day.', from: 'approved_draft' })
  assert.match(await book({ job_id, prep: `${NOTES}- The office: you told them you're willing to work on site in Utah every day.` }), SAID)
  assert.match(await book({ job_id, prep: `${NOTES}- Your side business: you've said you'd stop outside work once you start, yours to decide.` }), SAID)
})
test('their own words quoted in the line back it, and only the clause after "you said" is the claim, not what the note adds after it', async () => {
  const { job_id, book, answers } = await tools()
  await answers({ op: 'save', question: 'An in-office job?', answer: 'not too stoked about an in-office job if we can get something remote', from: 'person' })
  await answers({ op: 'save', question: 'Contract rate?', answer: "i'm willing to accept contract work at whatever i can get it at", from: 'person' })
  assert.doesNotMatch(await book({ job_id, prep: `${NOTES}- The office: on 12-18 you said "not too stoked about an in-office job if we can get something remote". Decide before the round.` }), SAID)
  assert.doesNotMatch(await book({ job_id, prep: `${NOTES}- Rate: you said you'd take contract work at whatever you can get, so a low number isn't a reason to end the call.` }), SAID)
  assert.match(await book({ job_id, prep: `${NOTES}- Rate: you said you'd take a pay cut to work here, so say yes to anything.` }), SAID)
})
test('a line saying what a form said is backed by that job\'s own form, question and answer together, so a small yes never backs a bigger claim', async () => {
  const { hunt, job_id, book } = await tools()
  hunt.log({ job_id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }); hunt.toldThem(job_id, [{ question: 'Are you able and willing to commute or relocate to Utah for this position?', answer: 'Yes' }])
  assert.doesNotMatch(await book({ job_id, prep: `${NOTES}- On their form you told them you're willing to commute or relocate to Utah.` }), SAID)
  assert.match(await book({ job_id, prep: `${NOTES}- On their form you told them you'd work on site in Lehi every day.` }), SAID)
})
