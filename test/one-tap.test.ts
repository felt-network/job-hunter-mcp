import assert from 'node:assert/strict'
import { test } from 'node:test'
import { oneTap } from '../src/text.ts'
import { atStake, sentTo, showing, worth } from '../web/lib.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const LONG = 'Their form asks for this, and it is the only thing that is left to fill in on an application that has otherwise been ready to go since the weekend. Once you tap, it goes.'

test('asking the same question again replaces its choices too', async () => {
  const { hunt } = aHunt(), say = await callerOf(hunt, 'ask_person'), q = 'What should go in the gender box?'
  await say({ question: q, why: 'A form requires it.', choices: ['Prefer not to say, on all of them', 'I\'ll tell you what to put'] })
  await say({ question: q, why: 'A form requires it.', choices: ['Prefer not to say', 'I\'ll tell you'] })
  assert.deepEqual(hunt.openAsks().map(a => JSON.parse(a.choices!) as string[]), [['Prefer not to say', 'I\'ll tell you']])
  await say({ question: q, why: 'A form requires it now.' })
  assert.deepEqual(hunt.openAsks().map(a => [a.why, (JSON.parse(a.choices!) as string[]).length]), [['A form requires it now.', 2]], 'left out, the choices stay')
})
test('an agent whose reason is too long for the one-tap list is told, and one whose reason fits is not', async () => {
  const { hunt } = aHunt(), say = await callerOf(hunt, 'ask_person'), ask = (why: string, choices = ['No', 'Yes']) => say({ question: 'Are you a pilot?', why, choices })
  assert.match(await ask(LONG), /FOLDED AWAY[\s\S]*130/)
  assert.doesNotMatch(await ask('The last box on a form that is ready to send.'), /FOLDED AWAY/)
  assert.equal(hunt.openAsks().length, 1, 'the shorter one took its place')
  assert.match(await ask(LONG), /never a fact they need/)
  assert.match(await ask('The last box.', ['I am a pilot with a licence', 'I am not a pilot at all']), /FOLDED AWAY[\s\S]*choices[\s\S]*never drop one/)
  assert.doesNotMatch(await say({ question: 'Tell us about a hard project in your own words', why: LONG }), /FOLDED AWAY/, 'something to write has its own place')
  assert.equal(hunt.openAsks().length, 2)
})
test('one tap means a short question, a short reason, and few short choices', () => {
  assert.ok(oneTap('Are you a pilot?', 'The form asks.', ['No', 'Yes']))
  assert.ok(oneTap('What is your middle name?', 'The form asks.', null))
  assert.ok(!oneTap('Are you a pilot?', LONG, ['No', 'Yes']))
  assert.ok(!oneTap('Why do you want this job?', 'The form asks.', null))
})
test('what an answer is worth is the best pay waiting on it, an hour counted as a year of hours', () => {
  const { hunt } = aHunt(), job = (company: string, pay_min: number | null, pay_max: number | null, pay_per: 'year' | 'hour' = 'year') => hunt.saveJob({ company, role: 'Engineer', ...(pay_min ? { pay_min } : {}), ...(pay_max ? { pay_max } : {}), pay_per }, 'agent').job
  const a = job('Fernhill', 90000, 120000), b = job('Oakline', 100, 120, 'hour'), none = job('Birch', null, null)
  assert.equal(worth([a, none]), 120000)
  assert.ok(worth([b]) > worth([a]))
  assert.equal(worth([none]), 0)
  assert.equal(atStake([a]), '$90K–120K')
  assert.equal(atStake([a, b, none]), 'up to $120 an hour')
  assert.equal(atStake([none]), null)
})

test('a link can open just the questions it names', () => {
  const ask = (id: number, kind = 'question') => ({ id, kind }), s = { asks: [ask(3), ask(5), ask(8, 'reply')] } as unknown as Parameters<typeof sentTo>[0]
  assert.deepEqual([sentTo(s, '#/?ask=5,3'), sentTo(s, '#/?ask=5,5, 99'), sentTo(s, '#/?ask=8'), sentTo(s, '#/?ask='), sentTo(s, '#/'), sentTo(s, '#/?task=3'), sentTo(s, '#/?ask=x,-1,2.5')], [[5, 3], [5, 99], null, null, null, null, null])
})
test('a question worded differently from one already open is shown beside it, so it is not asked twice', async () => {
  const { hunt } = aHunt(), say = await callerOf(hunt, 'ask_person')
  await say({ question: 'Can I use jobs@smiller.dev for companies whose forms refuse your felt.network address?', why: 'Two forms refuse it.', choices: ['Yes', 'No'] })
  await say({ question: 'What should your agent pick when a form asks for your pronouns?', why: 'A form asks.' })
  const told = await say({ question: 'Which email should forms use when they refuse your felt.network address?', why: 'Cigna refuses it.' })
  assert.match(told, /ALREADY OPEN AND CLOSE[\s\S]*#1 "Can I use jobs@smiller\.dev/)
  assert.doesNotMatch(told, /pronouns/)
  assert.match(told, /drop: 3, then ask #1 again, copying its question exactly[\s\S]*differ in what they ask, even slightly, keep both/)
  assert.doesNotMatch(await say({ question: 'Are you a pilot?', why: 'The form asks.', choices: ['No', 'Yes'] }), /ALREADY OPEN/)
})
test('a link to seven questions shows five, and each one answered lets the next one in', () => {
  const seven = [75, 43, 46, 67, 69, 71, 72]
  assert.deepEqual(showing(seven, [], 5), { shown: [75, 43, 46, 67, 69], waiting: 2 })
  assert.deepEqual(showing(seven, [43], 5), { shown: [75, 43, 46, 67, 69, 71], waiting: 1 }, 'the answered one stays in place with its undo')
  assert.deepEqual(showing(seven, [75, 43, 46, 67, 69], 5), { shown: seven, waiting: 0 })
})
