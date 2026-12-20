import assert from 'node:assert/strict'
import { test } from 'node:test'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const first = { cost: 'The contract starts in early March.', by: '2026-03-10' }, MAY = 'May they run a background check?'

test('a question that costs something to leave goes above one that more jobs wait on', async () => {
  const { hunt } = aHunt(), ask = await callerOf(hunt, 'ask_person')
  const ids = ['Alder', 'Birch', 'Cedar'].map(company => hunt.saveJob({ company, role: 'Engineer' }, 'agent').job.id)
  await ask({ question: 'How long have you used Go?', why: 'Two forms ask.', jobs: [ids[0], ids[1]] })
  assert.match(await ask({ question: MAY, why: 'The form is filled in.', jobs: [ids[2]], first }), /on their dashboard, at the top\./)
  assert.deepEqual(hunt.openAsks().map(a => [a.question, a.first]), [[MAY, first.cost], ['How long have you used Go?', null]])
})

test('asking the same question again with first moves it up, and is not a second question', async () => {
  const { hunt } = aHunt(), ask = await callerOf(hunt, 'ask_person'), q = { question: MAY, why: 'The form is filled in.' }
  await ask(q); await ask({ ...q, first })
  assert.deepEqual(hunt.openAsks().map(a => a.first), [first.cost])
  await ask(q)
  assert.deepEqual(hunt.openAsks().map(a => a.first), [first.cost], 'asking again without it does not take it down')
})

test('a third one is refused and the first two stay, until one is sent back or answered', async () => {
  const { hunt } = aHunt(), ask = await callerOf(hunt, 'ask_person'), at = (question: string) => ask({ question, why: 'Waiting.', first }), top = () => hunt.openAsks().filter(a => a.first).map(a => a.question)
  await at(MAY); await at('Can you start on the fourth?')
  assert.match(await at('Which laptop do you want?'), /"May they run a background check\?" and #2 "Can you start on the fourth\?" are at the top already/)
  assert.deepEqual(hunt.openAsks().map(a => a.question), [MAY, 'Can you start on the fourth?'], 'the refused one was not saved')
  await at(MAY); assert.equal(top().length, 2, 'one already up there can be asked again')
  await ask({ to_the_rest: 1 }); await at('Which laptop do you want?')
  assert.deepEqual(top(), ['Can you start on the fourth?', 'Which laptop do you want?'])
  hunt.answerAsk(2, 'Yes'); await at('Where should it be sent?')
  assert.equal(top().length, 2, 'an answered one makes room')
})

test('once its day has passed it goes back with the rest by itself, still open, and leaves room', async () => {
  const { hunt, clock } = aHunt(), ask = await callerOf(hunt, 'ask_person')
  await ask({ question: MAY, why: 'Waiting.', first }); await ask({ question: 'Can you start on the fourth?', why: 'Waiting.', first: { ...first, by: '2026-03-17' } })
  clock.now = '2026-03-11T05:30:00Z'; assert.equal(hunt.openAsks()[0]!.first, first.cost, 'the evening of the tenth, where they live')
  clock.now = '2026-03-11T16:00:00Z'
  assert.deepEqual(hunt.openAsks().map(a => [a.question, a.first !== null]), [['Can you start on the fourth?', true], [MAY, false]])
  assert.match(await ask({ question: 'Which laptop do you want?', why: 'Waiting.', first: { ...first, by: '2026-03-12' } }), /at the top\./)
})

test('a day that is gone or far off, an amount or a shout does not get to the top', async () => {
  const { hunt } = aHunt(), ask = await callerOf(hunt, 'ask_person'), tries = (f: object) => ask({ question: MAY, why: 'Waiting.', first: { ...first, ...f } })
  for (const by of ['2026-03-03', '2026-03-19', 'Friday']) assert.match(await tries({ by }), /isn't a day in the next two weeks/)
  for (const cost of ['You lose $36,000 in March.', 'Hurry!', ' ']) assert.match(await tries({ cost }), /one short plain fact/)
  assert.equal(hunt.openAsks().length, 0)
})

test('of two that cost something to leave, the sooner day comes first, however many jobs wait on the other', async () => {
  const { hunt } = aHunt(), ask = await callerOf(hunt, 'ask_person'), ids = ['Alder', 'Birch'].map(company => hunt.saveJob({ company, role: 'Engineer' }, 'agent').job.id)
  await ask({ question: 'Which address may I use?', why: 'Waiting.', jobs: ids, first: { ...first, by: '2026-03-12' } }); await ask({ question: MAY, why: 'Waiting.', first })
  assert.deepEqual(hunt.openAsks().map(a => a.question), [MAY, 'Which address may I use?'])
})
