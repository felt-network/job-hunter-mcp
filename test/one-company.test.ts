import assert from 'node:assert/strict'
import { test } from 'node:test'
import { asksWhere, matchForm } from '../src/boards.ts'
import { aboutThem, jobLimitIn, limitsIn } from '../src/text.ts'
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
test('an employer\'s own limit is read in the words they use, and a sentence about something else is not one', () => {
  const says = (line: string) => { const [l] = limitsIn(line); return l ? [l.most, l.days] : null }
  assert.deepEqual(says('- Application Limit: Candidates may submit a maximum of 3 applications within a 6-month period.'), [3, 183])
  assert.deepEqual(says('Candidates may submit up to 5 applications during any rolling 30-day period.'), [5, 30])
  assert.deepEqual(says('In order to run an efficient and fair recruiting process, we limit applicants to 2 applications across all roles per 60 days.'), [2, 60])
  assert.deepEqual(says('You can only apply to one role every 90 days.'), [1, 90])
  assert.deepEqual(says('Please apply to no more than two positions in a year.'), [2, 365])
  for (const x of ['You may hear from us within 30 days of your application.', 'You can review up to 50 applications per day.', 'Only 3 applications were chosen.', 'Applicants must have 5 years in similar roles, with 2 in the last year.', 'You will ship 3 jobs per week.', 'Apply once you have read the role.', 'External applicants are expected in our office 2 times per week, so they can settle in.']) assert.equal(says(x), null, x)
})
test('every limit a form lists is read, and the strictest one decides', () => {
  const form = ['Candidates may not apply more than 2 times in any 60 day span for any job in the Application Rules Group.', 'Candidates may not re-apply to the same role within 180 days if not presented with an offer', 'Candidates may not re-apply to any role within the Application Rules group within 60 days if not presented with an offer']
  assert.deepEqual(limitsIn(form.join('\n')).map(l => [l.most, l.days]), [[2, 60], [1, 60]])
  for (const [x, days] of [['Please wait 6 months before applying again.', 183], ['If you applied in the last 6 months, please do not reapply.', 183], ['You are welcome to reapply after one year.', 365], ['You can\'t apply again for 90 days.', 90]] as const) assert.deepEqual(limitsIn(x).map(l => [l.most, l.days]), [[1, days]], x)
  assert.deepEqual(limitsIn('You can send up to 3 applications in 60 days, and only one for the same role.').map(l => [l.most, l.days]), [[3, 60]])
  for (const x of ['We limit candidates to apply for the same job no more than once every 90 days.', 'We may not reply within 30 days, so there is no need to apply again.', 'Please reapply when a role fits.']) assert.deepEqual(limitsIn(x), [], x)
  const { hunt } = aHunt('2026-12-19T22:00:00.000Z'), sent = hunt.saveJob({ company: 'Tannhauser', role: 'Engineer', url: 'https://example.com/e' }, 'agent').job
  hunt.log({ job_id: sent.id, kind: 'applied', text: 'Thank you for applying', who: 'agent', at: '2026-12-14T13:15:00Z' })
  const said = hunt.check({ company: 'Tannhauser', role: 'Agent Engineer', limits: limitsIn(form.join('\n')) })
  assert.equal(said.verdict, 'stop'); assert.match(said.reasons.join(' '), /Feb 12/)
})
test('a limit learned when the form refused holds the next one back, says the day, and brings it up then', async () => {
  const { hunt, clock } = aHunt('2026-12-19T11:00:00.000Z'), put = (role: string) => hunt.saveJob({ company: 'Headwater', role, url: `https://example.com/${role.replace(/ /g, '-')}` }, 'agent').job
  const a = put('Staff Engineer'), b = put('Agent Engineer')
  hunt.log({ job_id: a.id, kind: 'applied', text: 'Thank you for applying', who: 'agent', at: '2026-10-28T10:00:00Z' }); hunt.log({ job_id: b.id, kind: 'applied', text: 'Thank you for applying', who: 'agent', at: '2026-12-09T10:00:00Z' })
  const c = hunt.saveJob({ company: 'Headwater', role: 'Product Engineer', url: 'https://example.com/pe', fit: 'strong', fit_why: 'You can only send 1 application there in 90 days, I think.' }, 'agent').job
  assert.equal(hunt.check({ company: 'Headwater', role: 'Product Engineer' }).verdict, 'go')
  hunt.log({ job_id: c.id, kind: 'note', text: 'The form refused it: we limit applicants to 2 applications across all roles per 60 days.', who: 'agent' })
  const no = hunt.check({ company: 'Headwater', role: 'Product Engineer' })
  assert.equal(no.verdict, 'stop'); assert.match(no.reasons.join(' '), /2 applications from one person in 60 days[\s\S]*Dec 27/)
  assert.equal(hunt.shut('Headwater', 'Designer'), 'company at its limit')
  assert.deepEqual(hunt.full().map(f => [f.job_id, f.opens!.slice(0, 10)]), [[c.id, '2026-12-27']]); assert.deepEqual(hunt.opened(), [])
  clock.now = '2026-12-27T12:00:00.000Z'
  assert.deepEqual([hunt.full(), hunt.opened().map(j => j.id), hunt.check({ company: 'Headwater', role: 'Product Engineer' }).verdict], [[], [c.id], 'go'])
  hunt.log({ job_id: c.id, kind: 'applied', text: 'Thank you for applying', who: 'agent' }); assert.deepEqual(hunt.opened(), [])
})
test('a form that refuses with how many may be open at once holds the next one until they close one', () => {
  const { hunt, clock } = aHunt('2026-12-10T20:00:00.000Z'), put = (role: string) => hunt.saveJob({ company: 'Headwater', role, url: `https://example.com/${role.replace(/ /g, '-')}` }, 'agent').job
  const a = put('Staff Engineer'), b = put('Agent Engineer'); for (const j of [a, b]) hunt.log({ job_id: j.id, kind: 'applied', text: 'Thank you for applying', who: 'agent', at: '2026-12-01T10:00:00Z' })
  const c = put('Design Engineer'), words = 'You have reached your application limit for this role. We limit one application per role and two active applications at a time to ensure the best possible candidate experience.'
  assert.deepEqual(limitsIn(words).map(l => [l.most, l.days]), [[2, null]])
  hunt.log({ job_id: c.id, kind: 'note', text: words, who: 'agent' })
  const no = hunt.check({ company: 'Headwater', role: 'Design Engineer' })
  assert.equal(no.verdict, 'stop'); assert.match(no.reasons.join(' '), /2 open applications from one person at a time, and 2 are open[\s\S]*turn one down/)
  assert.deepEqual([hunt.full().map(f => [f.job_id, f.days, f.opens]), hunt.opened(), hunt.shut('Headwater', 'Writer')], [[[c.id, null, null]], [], 'company at its limit'])
  clock.now = '2026-12-20T12:00:00.000Z'; hunt.log({ job_id: a.id, kind: 'rejected', text: 'We are moving ahead with others', who: 'agent' })
  assert.deepEqual([hunt.full(), hunt.opened().map(j => j.id), hunt.check({ company: 'Headwater', role: 'Design Engineer' }).verdict], [[], [c.id], 'go'])
})
test('a refusal that says you applied lately is a limit, unless it is only about the same job', () => {
  assert.deepEqual(limitsIn('I\'m sorry we are limiting applications to give everyone a chance. As you have applied for a position in this domain within the last 90 days, you cannot submit an application for this position.').map(l => [l.most, l.days]), [[1, 90]])
  assert.deepEqual(limitsIn('You may only apply to one role at a time.').map(l => [l.most, l.days]), [[1, null]])
  for (const x of ['You applied for this position in the last 90 days, so you cannot submit another application.', 'You can review two applications at a time.', 'Applicants may work on two jobs at a time.', 'We applied for a patent in the last 2 years and cannot discuss the application.']) assert.deepEqual(limitsIn(x), [], x)
})
test('a yes never answers a why, and years of one thing are not years of another', () => {
  const { hunt } = aHunt(), none = [null, false]
  hunt.saveAnswer({ question: 'Are you an AI agent applying for a candidate?', answer: 'Yes', said_by: 'you' })
  hunt.saveAnswer({ question: 'How many years of React experience?', answer: '10', said_by: 'you' })
  assert.deepEqual(ask(hunt, 'Oakline', 'What motivated you to apply to Oakline?', 'How many years have you run Kubernetes in production?', 'How many years of people management experience do you have?'), [none, none, none])
  assert.equal(ask(hunt, 'Oakline', 'How many years of professional experience do you have with React?')[0]![0], '10')
  assert.equal(hunt.findAnswers('How many years of Vue experience?', 0.5).length, 0)
})
test('a hybrid way of building is not a question about an office, and a middle name is not the whole name', () => {
  const { hunt } = aHunt(); hunt.saveAnswer({ question: 'Full name', answer: 'Dana Reyes', said_by: 'you' })
  assert.equal(asksWhere('Have you decided whether a problem needs custom ML, deterministic software, or a hybrid approach?'), null)
  assert.equal(asksWhere('Are you able to work hybrid, three days a week, in Denver?'), 'work')
  assert.deepEqual(ask(hunt, 'Acme', 'First and last name (legal name)', 'Middle Name'), [['Dana Reyes', true], [null, false]])
})
test('have you applied here before is answered from the hunt, never from the resume or an answer saved for another company', () => {
  const { hunt, clock } = aHunt('2026-03-04T16:00:00.000Z')
  hunt.saveResume('Sam Lee\nAcme, Engineer, 2020 to now\nBuilt the booking page.', 'resume.txt')
  const hint = (company: string, question: string, choices: string[] = ['Yes', 'No']) => matchForm(hunt, [{ question, required: true, kind: 'text', choices }], null, company)[0]!
  assert.match(hint('Foliohub', 'Have you applied for employment with Foliohub before?').hint!.say, /^ASK THEM\. Nothing here says they applied there, but this hunt is new/)
  const j = hunt.saveJob({ company: 'Foliohub', role: 'Staff Engineer' }, 'agent').job; hunt.log({ job_id: j.id, kind: 'applied', text: 'Thank you', who: 'agent' })
  hunt.saveAnswer({ question: 'Have you applied here before?', answer: 'No', said_by: 'you' })
  clock.now = '2026-12-19T16:00:00.000Z'
  for (const q of ['Have you applied for employment with Foliohub before?', 'Have you ever applied to a role here?', 'Have you previously applied to Foliohub?', 'Have you applied here before?', 'Have you applied for another role with Foliohub within the last 12 months?']) { const x = hint('Foliohub', q); assert.equal(x.answer, null, q); assert.match(x.hint!.say, /^Yes, so "Yes"\. Sent to them: Staff Engineer, 2026-03-04/, q) }
  assert.match(hint('Foliohub', 'Have you applied for another role with Foliohub within the last 6 months?').hint!.say, /^No, so "No"\. The last one was Staff Engineer, 2026-03-04, longer ago than the 6 months they ask about$/)
  assert.match(hint('Brightwell', 'Have you applied to Brightwell in the past year?').hint!.say, /^ASK THEM\. Nothing here says they applied there, but this hunt only goes back to 2026-03-04, and the form asks about longer than that\. .*Never answer No/)
  assert.match(hint('Brightwell', 'Have you applied to Brightwell in the last 30 days?').hint!.say, /^No, so "No"\. Nothing here says they applied there, and this hunt covers the whole 30 days/)
  assert.match(hint('Foliohub', 'Have you ever interviewed with us before?').hint!.say, /^ASK THEM\. Nothing here says they interviewed there, .*any time/, 'an application is not an interview')
  hunt.answerAsk(hunt.ask({ question: 'Have you ever interviewed with us before?', why: 'The form asks', jobs: [hunt.saveJob({ company: 'Brightwell', role: 'Engineer' }, 'agent').job.id] }).id, 'No')
  assert.deepEqual([hint('Brightwell', 'Have you ever interviewed with us before?').answer, hint('Brightwell', 'Have you ever interviewed with us before?').box], ['No', 'No'], 'once they have said, it is used for that company')
  assert.match(hint('Foliohub', 'Have you ever interviewed with us before?').hint!.say, /^ASK THEM/)
  hunt.log({ job_id: j.id, kind: 'interviewed', text: 'Talked to Bo', who: 'agent' })
  assert.match(hint('Foliohub', 'Have you ever interviewed with us before?').hint!.say, /^Yes, so "Yes"\. They interviewed there: Staff Engineer, 2026-12-19/)
  assert.equal(hint('Foliohub', 'Have you completed standardized assessments as part of a prior Foliohub application or employment process?').hint, null)
  assert.match(hint('Foliohub', 'Have you ever worked for Foliohub?').hint!.say, /^No\. Their resume doesn't name Foliohub/)
  for (const q of ['Have you applied machine learning to real products?', 'Have you applied design systems at scale?']) assert.doesNotMatch(hint('Foliohub', q, []).hint?.say ?? '', /applied there|Sent to them/, q)
})
test('a form that refuses one job for a while holds that job until the day it opens, counted from the last application there', () => {
  const ashby = 'You have reached your application limit for this job. You may apply no more than once every 90 days.'
  assert.deepEqual([limitsIn(ashby), jobLimitIn(ashby)?.days, jobLimitIn('We read every application within 90 days.')], [[], 90, null])
  const { hunt, clock } = aHunt('2026-12-22T23:30:00.000Z'), put = (role: string) => hunt.saveJob({ company: 'Larkspur', role, url: `https://example.com/${role.replace(/ /g, '-')}` }, 'agent').job
  const staff = put('Staff Product Engineer'), senior = put('Senior Product Engineer'), far = put('Solutions Consultant')
  hunt.log({ job_id: staff.id, kind: 'applied', text: 'Thank you for applying', who: 'agent', at: '2026-10-28T17:00:00Z' })
  assert.equal(hunt.check({ company: 'Larkspur', role: 'Senior Product Engineer', url: senior.url! }).verdict, 'go')
  hunt.log({ job_id: senior.id, kind: 'note', text: 'Not sent. The form said: "You have reached your application limit for this job. You may apply no more than once every 90 days."', who: 'agent' })
  const no = hunt.check({ company: 'Larkspur', role: 'Senior Product Engineer', url: senior.url! })
  assert.equal(no.verdict, 'stop'); assert.match(no.reasons.join(' '), /Held until 2027-01-26[\s\S]*once every 90 days/)
  assert.equal(hunt.check({ company: 'Larkspur', role: 'Solutions Consultant', url: far.url! }).verdict, 'go')
  hunt.log({ job_id: far.id, kind: 'note', text: 'They said they read this job within 90 days and answer every application.', who: 'agent' })
  assert.equal(hunt.job(far.id).wait_until, null)
  clock.now = '2027-01-26T18:00:00.000Z'
  assert.equal(hunt.check({ company: 'Larkspur', role: 'Senior Product Engineer', url: senior.url! }).verdict, 'go')
})
