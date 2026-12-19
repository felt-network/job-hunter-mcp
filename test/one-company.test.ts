import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchForm } from '../src/boards.ts'
import { aboutThem } from '../src/text.ts'
import { aHunt } from './helpers.ts'

const ask = (hunt: ReturnType<typeof aHunt>['hunt'], company: string, ...questions: string[]) => matchForm(hunt, questions.map(question => ({ question, required: true, kind: 'text', choices: [] })), null, company).map(m => [m.answer, m.sure])

test('what was written for one company never goes to another', () => {
  const { hunt } = aHunt(), at = (company: string) => hunt.saveJob({ company, role: 'Engineer' }, 'agent').job.id, fern = at('Fernhill'), oak = at('Oakline')
  const say = (question: string, job: number, answer: string) => hunt.answerAsk(hunt.ask({ question, why: 'The form asks', jobs: [job] }).id, answer)
  say('Why does Fernhill\'s mission resonate with you?', fern, 'You help people rent fairly.')
  say('Why do you want to work here?', fern, 'For the renters.')
  say('Tell us about a hard project', fern, 'The one at Fernhill taught me most.')
  assert.deepEqual(ask(hunt, 'Oakline', 'Why does Oakline\'s mission resonate with you?', 'Why do you want to work here?', 'Why do you want to work at Oakline?', 'Tell us about a hard project'), [[null, false], [null, false], [null, false], [null, false]])
  assert.deepEqual(ask(hunt, 'Fernhill Inc', 'Why do you want to work here?'), [['For the renters.', true]])
  say('Why do you want to work here?', oak, 'For the trees.')
  assert.deepEqual([ask(hunt, 'Oakline', 'Why do you want to work here?'), ask(hunt, 'Fernhill', 'Why do you want to work here?')], [[['For the trees.', true]], [['For the renters.', true]]])
})
test('what is true everywhere is still said once', () => {
  const { hunt } = aHunt(), job = hunt.saveJob({ company: 'Fernhill', role: 'Engineer' }, 'agent').job.id
  hunt.answerAsk(hunt.ask({ question: 'Can you lift 50 pounds?', why: 'The form asks', jobs: [job] }).id, 'Yes')
  assert.deepEqual(ask(hunt, 'Oakline', 'Can you lift 50 pounds?'), [['Yes', true]])
  hunt.saveAnswer({ question: 'Why do you want to work here?', answer: 'I like the work.', said_by: 'you' })
  assert.deepEqual(ask(hunt, 'Oakline', 'Why do you want to work here?'), [['I like the work.', false]])
})
test('a question about one company is asked once for each', () => {
  const { hunt } = aHunt(), a = hunt.saveJob({ company: 'Fernhill', role: 'Engineer' }, 'agent').job.id, b = hunt.saveJob({ company: 'Oakline', role: 'Engineer' }, 'agent').job.id, q = 'What interests you about this role?'
  assert.throws(() => hunt.ask({ question: q, why: 'Form', jobs: [a, b] }), /one company/)
  assert.notEqual(hunt.ask({ question: q, why: 'Form', jobs: [a] }).id, hunt.ask({ question: q, why: 'Form', jobs: [b] }).id)
  for (const t of ['Why us?', 'What excites you about our product?', 'What drew you to this company?', 'Why are you interested in this position?']) assert.ok(aboutThem(t), t)
  for (const t of ['Are you authorized to work in the US?', 'Why are you leaving your job?', 'What motivates you?', 'Are you able to work from our office?', 'What are your pay expectations for this role?']) assert.ok(!aboutThem(t), t)
})
