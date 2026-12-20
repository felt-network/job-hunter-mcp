import assert from 'node:assert/strict'
import { test } from 'node:test'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const form = [{ question: 'Resume', answer: 'resume.pdf' }], RESUME = 'Dana Reed\nWelder, Alder Works, 2019 to 2026\nRan the night shift and trained four people.'

test('of the applications the person sends, the best fit comes first, then the best paid, and unposted pay last', async () => {
  const { hunt } = aHunt(), save = await callerOf(hunt, 'save_jobs')
  const add = async (company: string, o: object): Promise<void> => {
    const { id } = hunt.saveJob({ company, role: 'Engineer', url: `https://${company.toLowerCase()}.example/jobs/1`, fit: 'good', fit_why: 'The same work as before.', ...o }, 'agent').job
    await save({ jobs: [{ id, hand_over: { why: 'The form ends in a human check.', form } }] })
  }
  await add('Alder', {})
  await add('Birch', { pay_min: 120000, pay_max: 150000, pay_per: 'year' })
  await add('Cedar', { pay_min: 90, pay_max: 100, pay_per: 'hour' })
  await add('Dogwood', { pay_min: 160000, pay_per: 'year' })
  await add('Elm', { pay_max: 80000, pay_per: 'year', fit: 'strong' })
  assert.deepEqual(hunt.handedOver().map(j => j.company), ['Elm', 'Cedar', 'Dogwood', 'Birch', 'Alder'])
})

test('a line that waits for the person to read it can\'t say today, tomorrow or yesterday', async () => {
  const { hunt } = aHunt(), ask = await callerOf(hunt, 'ask_person'), save = await callerOf(hunt, 'save_jobs'), answers = await callerOf(hunt, 'answers')
  const { id } = hunt.saveJob({ company: 'Alder', role: 'Engineer', url: 'https://alder.example/jobs/1' }, 'agent').job
  assert.match(await ask({ question: 'Can you start in March?', why: 'They want to know by tomorrow.' }), /You wrote "tomorrow"\. They may read this on another day, when that is wrong\.[\s\S]*Friday, March 6/)
  assert.match(await ask({ question: 'Can you start in March?', why: 'They asked.', first: { cost: 'They decide tonight.', by: '2026-03-06' } }), /You wrote "tonight"/)
  assert.match(await save({ jobs: [{ id, hand_over: { why: 'It closes This Evening.', form } }] }), /You wrote "This Evening"/)
  await answers({ op: 'resume', answer: RESUME })
  assert.match(await answers({ op: 'resume', answer: `${RESUME}\nWelding certificate`, why: 'They have had it since 4 PM today.' }), /You wrote "since 4 PM"/)
  assert.deepEqual([hunt.openAsks().length, hunt.handedOver().length], [0, 0], 'nothing was kept')
})

test('a date, a shift, a name, a quote and the question itself are all fine', async () => {
  const { hunt } = aHunt(), ask = await callerOf(hunt, 'ask_person')
  const why = ['The form closes Friday, March 6.', 'The shift is 6 AM to 2 PM, and you need to be there by 5:45 AM.', 'They\'ve had the new one since 4:14 PM on Tuesday, March 3.', 'They\'ve had it since 4:14 PM, March 3.', 'Tomorrow.io\'s form asks.', 'It is on your Today page too.', 'Their form says "answer today".', 'Their form says “answer tomorrow”.']
  for (const [n, line] of why.entries()) assert.match(await ask({ question: `What do you use today, number ${'abcdefgh'[n]}?`, why: line, choices: ['One', `Other ${n}`] }), /on their dashboard/, line)
  assert.match(await ask({ question: 'Is the new resume right?', why: 'They\'ve had the new one since 4:14 PM.' }), /You wrote "since 4:14 PM"/)
})

test('asking the same question again replaces the line under it, and one only worded like it does not', async () => {
  const { hunt } = aHunt(), ask = await callerOf(hunt, 'ask_person'), Q = 'How many years have you used a forklift at work?'
  await ask({ question: Q, why: 'Two forms ask.' }); await ask({ question: Q, why: 'Three forms ask, and one closes Friday, March 6.' })
  assert.deepEqual(hunt.openAsks().map(a => a.why), ['Three forms ask, and one closes Friday, March 6.'])
  await ask({ question: 'For how many years have you used a forklift at work?', why: 'Alder asks.' })
  assert.deepEqual(hunt.openAsks().map(a => a.why), ['Three forms ask, and one closes Friday, March 6.'])
})
