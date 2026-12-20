import { APPROVED_DRAFT } from '../src/hunt.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agreedTo, basicAnswer, basicOf, boxFor, missingBasics, notSaying, toldOf, zoneDoubt, tellsFloor } from '../src/basics.ts'
import { matchForm } from '../src/boards.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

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
test('what was agreed to in their name is told apart from what was answered', () => {
  for (const [question, answer] of [['I certify that the information in this application is true.', 'Yes'], ['Privacy notice for applicants', 'Acknowledge'], ['Candidate terms', 'I agree'], ['By submitting this, you consent to us storing your details', 'Ticked']] as const) assert.equal(agreedTo({ question, answer }), true, question)
  for (const [question, answer] of [['Do you need sponsorship?', 'No'], ['When could you start?', 'Two weeks after an offer'], ['Cover letter', 'I agree with how you run your clinics.'], ['Why us?', 'You design the service, not only the screens.']] as const) assert.equal(agreedTo({ question, answer }), false, question)
})
test('what every form asks and nobody has answered yet is named, and stops being named once it is', () => {
  const left = missingBasics(saved).map(b => b.question)
  assert.ok(left.includes('Email') && left.includes('Phone') && !left.includes('Full name') && !left.includes('City and state') && !left.some(q => /18|relatives/.test(q)))
  assert.ok(missingBasics([]).find(b => b.question === 'Phone')!.private)
  assert.deepEqual(missingBasics(missingBasics([]).map(b => ({ question: b.question, answer: 'x' }))), [])
})
test('the box to tick is named when it is certain, and never guessed', () => {
  const yn = ['Yes', 'No']
  assert.equal(boxFor('Yes, US citizen', yn, true), 'Yes')
  assert.equal(boxFor('Yes, US citizen', yn, false), null)
  assert.equal(boxFor('No', yn, false), null)
  assert.equal(boxFor('Yes, US citizen', ['US Citizen', 'Green Card Holder', 'H1B Visa'], false), 'US Citizen')
  assert.equal(boxFor('No', ['Yes, I will need it in the future.', 'No, I am authorized to work.'], true), 'No, I am authorized to work.')
  assert.equal(boxFor('No', ['Yes', 'No, but I am willing to.', 'No, and I am not willing to.'], true), null)
  assert.equal(boxFor('OH', ['N/A', 'Ohio', 'Oklahoma'], true), 'Ohio')
  assert.equal(boxFor('Columbus, Ohio', ['OH', 'OK'], true), 'OH')
  assert.equal(boxFor('United States', ['United Kingdom', 'United States of America', 'United States Minor Outlying Islands'], true), 'United States of America')
  assert.equal(boxFor('she/her', ['He/him/his', 'She/her/hers'], true), 'She/her/hers')
  assert.equal(boxFor('Referral', ['Employee Referral', 'Customer Referral'], true), null)
  assert.equal(boxFor('LinkedIn', ['Indeed', 'Other'], true), null)
})

test('a city and a time zone that disagree are noticed, and a state with two zones is not', () => {
  const at = (zone: string, place: string) => zoneDoubt(zone, [{ question: 'City and state', answer: place }], new Date('2026-12-18T12:00:00Z'))?.zone ?? null
  assert.equal(at('America/Chicago', 'Columbus, OH'), 'America/New_York')
  assert.equal(at('America/Chicago', 'Columbus, Ohio 43004'), 'America/New_York')
  assert.deepEqual([at('America/Detroit', 'Columbus, OH'), at('America/Chicago', 'Nashville, TN'), at('America/New_York', 'Knoxville, TN'), at('America/Boise', 'Ogden, Utah')], [null, null, null, null])
  assert.deepEqual([at('America/Denver', 'Phoenix, AZ'), at('America/Phoenix', 'Mesa, AZ'), at('America/Phoenix', 'Ogden, UT')], ['America/Phoenix', null, 'America/Denver'])
  assert.deepEqual([at('America/Chicago', 'Columbus'), at('America/Chicago', 'Leeds, England')], [null, null])
})
test('once the person says which time they keep, they are not asked again until they move', () => {
  const { hunt } = aHunt()
  hunt.setRules({ time_zone: 'America/Chicago' })
  hunt.saveAnswer({ question: 'City and state', answer: 'Columbus, OH', said_by: 'you' })
  assert.deepEqual(hunt.zoneDoubt(), { place: 'Columbus, OH', zone: 'America/New_York' })
  hunt.setRules({ pay_floor: 90_000 })
  assert.ok(hunt.zoneDoubt())
  hunt.setRules({ time_zone: 'America/Chicago' })
  assert.equal(hunt.zoneDoubt(), null)
  hunt.saveAnswer({ question: 'City and state', answer: 'Salem, OR', said_by: 'you' })
  assert.equal(hunt.zoneDoubt()?.place, 'Salem, OR')
  hunt.setRules({ time_zone: 'America/Los_Angeles' })
  assert.equal(hunt.zoneDoubt(), null)
})
test('an answer the person never gave is theirs once they say it is right', () => {
  const { hunt } = aHunt()
  for (const [question, said_by] of [['Phone', 'you'], ['Years of welding', 'your resume'], ['Why us?', APPROVED_DRAFT]] as const) hunt.saveAnswer({ question, answer: '8', said_by })
  assert.deepEqual(hunt.unsureAnswers().map(a => a.question), ['Years of welding'])
  hunt.confirmAnswers(hunt.unsureAnswers().map(a => a.id))
  assert.deepEqual([hunt.unsureAnswers().length, hunt.answers().find(a => a.question === 'Years of welding')!.said_by], [0, 'you'])
})
test('what they were told is read pay first and paperwork last', () => {
  const told = ['Do you need a visa?', 'Why us?', 'Desired salary', 'Are you legally authorized to work here?', 'When can you start?'].map(question => ({ question, answer: 'x' }))
  assert.deepEqual(toldOf({ told: JSON.stringify(told), applied_at: null }).map(t => t.question), ['Desired salary', 'When can you start?', 'Why us?', 'Do you need a visa?', 'Are you legally authorized to work here?'])
  assert.deepEqual(toldOf({ told: null, applied_at: null }), [])
})

test('an answer that gives away the least they would take is caught, and a range or a wish is not', () => {
  for (const a of ['Target $80,000, floor $60,000', '$30 an hour, not below $25', 'At least 70k', 'Lowest I would take is $22', "I won't accept less than $90,000"]) assert.ok(tellsFloor('Desired pay', a), a)
  for (const a of ['$80,000', '$70,000 to $85,000', 'Open, depending on the whole offer', '$24 an hour']) assert.ok(!tellsFloor('What salary are you looking for?', a), a)
  assert.ok(!tellsFloor('Years of welding experience?', 'At least 9'))
})

test('an offer to pay for a move is not a question about a visa', () => {
  const { hunt } = aHunt()
  hunt.saveAnswer({ question: 'Will you now or in the future require visa sponsorship?', answer: 'No', said_by: 'you' })
  const ask = (question: string) => matchForm(hunt, [{ question, required: false, kind: 'String', choices: [] }])[0]!
  assert.equal(ask('Are you open to (sponsored) relocation to SF?').answer, null)
  assert.equal(ask('Do you require visa sponsorship?').answer, 'No')
})
test('declining to say is worded a hundred ways, and one answer finds the box for it', () => {
  for (const b of ['Prefer not to say', 'Decline To Self Identify', "I don't wish to answer", 'I do not want to answer', 'Choose not to disclose', "I'd rather not say", 'Prefer Not to Specify']) {
    assert.ok(notSaying(b), b)
    assert.equal(boxFor('Prefer not to say', ['She, Her, Hers, Herself', 'He, Him, His, Himself', b, 'Other'], true), b)
  }
  for (const b of ['He, Him, His, Himself', 'No', 'Not a veteran', 'I have not worked here', 'Other', 'I am not a protected veteran']) assert.ok(!notSaying(b), b)
  assert.equal(boxFor('He/him', ['She, Her, Hers, Herself', 'He, Him, His, Himself', 'They, Them, Theirs, Themself', 'Decline To Self Identify'], true), 'He, Him, His, Himself')
})

test('an address some forms refuse for its long ending is said when it is saved, and the spare one is kept apart', async () => {
  const { hunt } = aHunt(), answers = await callerOf(hunt, 'answers'), save = (question: string, answer: string) => answers({ op: 'save', question, answer, from: 'person' })
  assert.match(await save('Email', 'dana@hollis.photography'), /SOME FORMS REFUSE THIS ADDRESS: an ending as long as \.photography.*Never make one for them\./)
  for (const [q, a] of [['Email', 'dana@hollis.com'], ['Email', 'dana@mail.hollis.co.uk'], ['What is your website?', 'dana@hollis.photography']] as const) assert.doesNotMatch(await save(q, a), /REFUSE/, a)
  await save('Email', 'dana@hollis.photography'); await save('Email for forms that refuse the first one', 'dana@hollis.com')
  assert.equal(basicAnswer('Email address', hunt.answers())?.answer, 'dana@hollis.photography')
})
test('a form that asks which state they live in now is answered from their city and state, however it says it', () => {
  const at = [{ question: 'City and state', answer: 'Columbus, OH' }], said = (q: string) => { const a = basicAnswer(q, at); return a ? [a.answer, a.sure] : null }
  for (const q of ['Which state are you currently a resident in?', 'Which U.S. State or Canadian Province do you reside in?', 'What state are you located in?', 'State/Province of residence.', 'Please select the state in which you currently reside', 'Please enter the state you reside in:', 'In which state do you currently reside?', 'What is your current state of residency?', 'State (If you do not live in any of the states listed, please select Other.)']) assert.deepEqual(said(q), ['OH', true], q)
  for (const q of ['What state do you plan to move to?', 'Which state would you prefer to work in?', 'In what state was your license issued?', 'Which states have you lived in during the last seven years?', 'In which state did you attend high school?', 'What state will you be based in at the start of your employment?', 'Are you legally authorized to work in the state where this job is located?']) assert.notEqual(said(q)?.[1], true, q)
})
test('the box for their state is found however the form writes it', () => {
  for (const [box, other] of [['Ohio (OH)', 'Oklahoma (OK)'], ['OH - Ohio', 'OK - Oklahoma'], ['Ohio', 'Oklahoma'], ['OH', 'OK']] as const) assert.equal(boxFor('OH', [other, box, 'Other'], true), box)
  assert.equal(boxFor('OH', ['Oklahoma (OK)', 'Other'], true), null)
})
