import assert from 'node:assert/strict'
import { test } from 'node:test'
import { basicAnswer, basicOf, missingBasics } from '../src/basics.ts'

const saved = [['Full name', 'Dana Reyes'], ['City and state', 'Columbus, OH'], ['Are you legally authorized to work in the United States?', 'Yes'], ['Will you now or in the future require visa sponsorship?', 'No'], ['Desired salary', '95,000'], ['Are you at least 18 years old?', 'Yes']].map(([question, answer]) => ({ question: question!, answer: answer! }))
const said = (q: string) => { const a = basicAnswer(q, saved); return a && [a.answer, a.sure] }

test('a form asks the same thing in many ways, and gets the same answer', () => {
  for (const q of ['First Name', 'Legal First Name', 'Preferred First Name']) assert.deepEqual(said(q), ['Dana', true], q)
  assert.deepEqual(said('Last Name'), ['Reyes', true])
  for (const q of ['Location', 'Where are you currently located?', 'City, State']) assert.deepEqual(said(q), ['Columbus, OH', true], q)
  assert.deepEqual([said('City'), said('State/Province')], [['Columbus', true], ['OH', true]])
  for (const q of ['Are you authorized to work in the country for which you applied?', 'Are you currently authorized to work in the U.S.?', 'Are you legally authorized to work in the country where this position is based?']) assert.deepEqual(said(q), ['Yes', true], q)
  for (const q of ['Do you require visa sponsorship?', 'Will you now or in the future require sponsorship for employment visa status (e.g. H-1B)?', 'Will you now or will you in the future require employment visa sponsorship to work in the country in which the job is located?']) assert.equal(said(q)?.[0], 'No', q)
  for (const q of ['What is your desired salary?', 'What are your salary expectations?']) assert.deepEqual(said(q), ['95,000', true], q)
  assert.deepEqual(said('Are you 18 or older?'), ['Yes', true])
})
test('an answer is never called sure for another country, or for a question turned around', () => {
  for (const q of ['Will you now or in the future require sponsorship to work in Singapore?', 'Do you now or in the future require sponsorship for employment visa status in Poland?', 'Are you legally authorized to work in Canada?', 'Are you authorized to work in the United States without sponsorship?', 'What is your work authorization status?', 'At this time Acme is unable to provide employment sponsorship. Will you require it?']) assert.equal(said(q)?.[1] ?? false, false, q)
  for (const q of ['Why do you want to work here?', 'Do you live near a place you love?', 'Company name', 'What is your favorite city?']) assert.equal(basicOf(q), null, q)
  assert.equal(basicAnswer('First name', [{ question: 'Full name', answer: 'Ana Maria de la Cruz' }])?.sure, false)
})
test('what every form asks and nobody has answered yet is named, and stops being named once it is', () => {
  const left = missingBasics(saved).map(b => b.question)
  assert.ok(left.includes('Email') && left.includes('Phone') && !left.includes('Full name') && !left.includes('City and state') && !left.some(q => /18|relatives/.test(q)))
  assert.ok(missingBasics([]).find(b => b.question === 'Phone')!.private)
  assert.deepEqual(missingBasics(missingBasics([]).map(b => ({ question: b.question, answer: 'x' }))), [])
})
