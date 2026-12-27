import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fits } from '../src/boards.ts'
import { aHunt, ASHBY } from './helpers.ts'

const sent = (hunt: ReturnType<typeof aHunt>['hunt'], company: string, role: string, url?: string) => {
  const { job } = hunt.saveJob({ company, role, ...(url ? { url } : {}) }, 'agent')
  return hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }).job
}

test('the same posting under a different link is stopped', () => {
  const { hunt } = aHunt()
  sent(hunt, 'Acme', 'Engineer', ASHBY)
  assert.equal(hunt.check({ company: 'ACME Inc.', url: `${ASHBY}/application?utm_source=linkedin` }).verdict, 'stop')
})
test('the limit per company counts every spelling of its name and only recent sends', () => {
  const { hunt, clock } = aHunt()
  hunt.setRules({ per_company: 2, company_days: 30 })
  sent(hunt, 'Acme', 'Engineer'); sent(hunt, 'Acme, Inc.', 'Designer')
  assert.equal(hunt.check({ company: 'The Acme Company', role: 'Analyst' }).verdict, 'stop')
  clock.now = '2026-04-20T16:00:00.000Z'
  assert.equal(hunt.check({ company: 'Acme', role: 'Analyst' }).verdict, 'go')
})
test('a company on the never list is stopped, and one that only looks similar is not', () => {
  const { hunt } = aHunt()
  hunt.setRules({ never: ['Acme'] })
  assert.equal(hunt.check({ company: 'Acme Labs', role: 'Engineer' }).verdict, 'stop')
  assert.equal(hunt.check({ company: 'Acmeon', role: 'Engineer' }).verdict, 'go')
})
test('pay under the floor and a role that looks reposted go to the person', () => {
  const { hunt } = aHunt()
  hunt.setRules({ pay_floor: 120_000 })
  assert.equal(hunt.check({ company: 'Low', role: 'Engineer', pay_max: 90_000 }).verdict, 'ask')
  assert.equal(hunt.check({ company: 'Hourly', role: 'Engineer', pay_max: 90, pay_per: 'hour' }).verdict, 'go')
  sent(hunt, 'Acme', 'Senior Product Engineer')
  assert.equal(hunt.check({ company: 'Acme', role: 'Product Engineer, Senior' }).verdict, 'ask')
})
test('when the person approves each application, only their yes for that job lets it through', () => {
  const { hunt } = aHunt()
  hunt.setRules({ agent_applies: 'asks' })
  const a = hunt.saveJob({ company: 'Acme', role: 'Engineer', url: ASHBY }, 'agent').job
  const b = hunt.saveJob({ company: 'Other', role: 'Engineer', url: ASHBY.replace('1111', '9999') }, 'agent').job
  assert.equal(hunt.check({ company: 'Acme', url: ASHBY }).verdict, 'ask')
  hunt.answerAsk(hunt.askApproval(a.id).id, 'Apply')
  assert.equal(hunt.check({ company: 'Acme', url: ASHBY }).verdict, 'go')
  assert.equal(hunt.check({ company: 'Other', url: b.url! }).verdict, 'ask')
  hunt.answerAsk(hunt.askApproval(b.id).id, 'Skip')
  assert.equal(hunt.job(b.id).stage, 'skipped')
  assert.notEqual(hunt.check({ company: 'Other', url: b.url! }).verdict, 'go')
})
test('an application without proof is refused, and so is applying twice', () => {
  const { hunt } = aHunt()
  const { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  assert.throws(() => hunt.log({ job_id: job.id, kind: 'applied', text: 'done', who: 'agent' }), /proof/)
  assert.equal(hunt.job(job.id).stage, 'saved')
  hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' })
  assert.throws(() => hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }), /already applied/)
})
test('a question already answered is found again, and one asked twice stays one question', () => {
  const { hunt } = aHunt()
  const q = hunt.ask({ question: 'What is your notice period?', why: 'A form asks' })
  assert.equal(hunt.ask({ question: 'What is your notice period', why: 'Another form' }).id, q.id)
  hunt.answerAsk(q.id, 'Two weeks')
  assert.equal(hunt.findAnswers('Notice period?')[0]?.answer, 'Two weeks')
  assert.equal(hunt.openAsks().length, 0)
})
test('a rejection clears what was owed and lets go of the times held', () => {
  const { hunt } = aHunt()
  const job = sent(hunt, 'Acme', 'Engineer')
  hunt.log({ job_id: job.id, kind: 'reply', text: 'Can we talk?', who: 'agent', needs_reply: true })
  hunt.holdTimes({ person: 'Ana', job_id: job.id, slots: [{ starts: '2026-03-05T11:00', minutes: 30 }] })
  assert.equal(hunt.owedReplies().length, 1)
  hunt.log({ job_id: job.id, kind: 'rejected', text: 'Not this time', who: 'agent' })
  assert.deepEqual([hunt.owedReplies().length, hunt.holds().length, hunt.job(job.id).stage], [0, 0, 'rejected'])
})
test('rules that make no sense are refused and the old ones stay', () => {
  const { hunt } = aHunt()
  assert.throws(() => hunt.setRules({ hours: { mon: { from: '17:00', until: '10:00' } } }))
  assert.throws(() => hunt.setRules({ time_zone: 'Mars/Olympus' }))
  assert.throws(() => hunt.setRules({ hours: { mon: null, tue: null, wed: null, thu: null, fri: null } }), /At least one day/)
  assert.deepEqual(hunt.rules().hours.mon, { from: '10:00', until: '17:00' })
})
test('an answer taken back is forgotten, and a skipped job comes back', () => {
  const { hunt } = aHunt()
  const q = hunt.ask({ question: 'Would you travel?', why: 'A form asks', choices: ['Yes', 'No'] })
  hunt.answerAsk(q.id, 'Yes'); hunt.reopenAsk(q.id)
  assert.deepEqual([hunt.answers().length, hunt.openAsks().length], [0, 1])
  const { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent'), a = hunt.askApproval(job.id)
  hunt.answerAsk(a.id, 'Skip'); hunt.reopenAsk(a.id)
  assert.equal(hunt.job(job.id).stage, 'saved')
})
test('nothing is offered or booked on a day off', () => {
  const { hunt } = aHunt()
  hunt.setRules({ days_off: ['2026-03-05'] })
  assert.deepEqual(hunt.freeTimes({ minutes: 30, from: '2026-03-05', to: '2026-03-05' }), [])
  assert.throws(() => hunt.book({ title: 'Acme', starts: '2026-03-05T11:00', minutes: 30, who: 'agent' }), /day off/)
})
test('an interview written down late does not reopen a job they already said no to', () => {
  const { hunt, clock } = aHunt()
  const job = sent(hunt, 'Acme', 'Engineer')
  clock.now = '2026-03-20T16:00:00.000Z'
  hunt.log({ job_id: job.id, kind: 'rejected', text: 'They went with someone else.', who: 'agent' })
  clock.now = '2026-03-22T16:00:00.000Z'
  assert.equal(hunt.log({ job_id: job.id, kind: 'interviewed', text: 'We talked.', at: '2026-03-10T10:00', who: 'agent' }).job.stage, 'rejected')
  assert.equal(hunt.log({ job_id: job.id, kind: 'reply', text: 'Our first choice fell through.', who: 'agent' }).job.stage, 'talking')
})
test('taking back a wrong entry puts the job where it would have been, and an agent leaves a note', () => {
  const { hunt, clock } = aHunt()
  const job = sent(hunt, 'Acme', 'Engineer')
  clock.now = '2026-03-05T16:00:00.000Z'
  const reply = hunt.log({ job_id: job.id, kind: 'reply', text: 'Can we talk?', person: 'Ann', needs_reply: true, who: 'agent' })
  assert.equal(hunt.owedReplies().length, 1)
  assert.equal(hunt.takeBack(reply.event, 'agent', 'It was about another company').stage, 'applied')
  assert.equal(hunt.owedReplies().length, 0)
  assert.match(hunt.jobEvents(job.id).map(e => e.text).join('\n'), /Took back "reply".*Can we talk\?.*another company/)
  const first = hunt.jobEvents(job.id).find(e => e.kind === 'applied')!
  const undone = hunt.takeBack(first.id, 'you')
  assert.equal(undone.stage, 'saved'); assert.equal(undone.applied_at, null); assert.equal(undone.proof, null)
  assert.equal(hunt.jobEvents(job.id).filter(e => e.kind === 'note').length, 1)
})
test('taking back an answer makes the person owed one again, and what the app wrote can\'t be taken back', () => {
  const { hunt, clock } = aHunt()
  const job = sent(hunt, 'Acme', 'Engineer')
  clock.now = '2026-03-05T16:00:00.000Z'
  hunt.log({ job_id: job.id, kind: 'reply', text: 'Can we talk?', needs_reply: true, who: 'agent' })
  clock.now = '2026-03-05T17:00:00.000Z'
  const answer = hunt.log({ job_id: job.id, kind: 'answered', text: 'Yes, Tuesday.', who: 'agent' })
  assert.equal(hunt.owedReplies().length, 0)
  hunt.takeBack(answer.event, 'you')
  assert.equal(hunt.owedReplies().length, 1)
  assert.throws(() => hunt.takeBack(hunt.jobEvents(job.id).find(e => e.kind === 'saved')!.id, 'you'), /written by the app/)
})
test('open jobs come nearest interview first, then talking, then the best fit, then the ones still waiting', () => {
  const { hunt } = aHunt()
  for (const [company, fit] of [['Best', 'strong'], ['Worst', 'stretch']] as const) hunt.saveJob({ company, role: 'Engineer', fit, fit_why: 'Because.' }, 'agent')
  sent(hunt, 'Waiting', 'Engineer')
  const later = sent(hunt, 'Later', 'Engineer'), sooner = sent(hunt, 'Sooner', 'Engineer'), talking = sent(hunt, 'Talking', 'Engineer')
  hunt.book({ title: 'Sooner', starts: '2026-03-06T11:00', minutes: 30, who: 'agent', job_id: sooner.id })
  hunt.book({ title: 'Later', starts: '2026-03-09T11:00', minutes: 30, who: 'agent', job_id: later.id })
  hunt.log({ job_id: talking.id, kind: 'reply', text: 'Hello', who: 'agent' })
  assert.deepEqual(hunt.jobs({ tab: 'open', quietBefore: '2026-01-01T00:00:00.000Z' }).rows.map(j => j.company), ['Sooner', 'Later', 'Talking', 'Best', 'Worst', 'Waiting'])
  const { hunt: two } = aHunt(), went = (company: string, at: string) => two.log({ job_id: two.saveJob({ company, role: 'Engineer' }, 'agent').job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent', at }).job
  const first = went('First', '2026-02-20T17:00:00.000Z')
  went('Second', '2026-02-24T17:00:00.000Z')
  two.log({ job_id: first.id, kind: 'receipt', text: 'We got it', who: 'agent' })
  assert.deepEqual(two.jobs({ tab: 'waiting', quietBefore: '2026-01-01T00:00:00.000Z' }).rows.map(j => j.company), ['Second', 'First'])
})
test('the person can say apply or skip without being asked, and take it back until it is sent', () => {
  const { hunt } = aHunt()
  hunt.setRules({ agent_applies: 'asks' })
  const { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer', url: ASHBY }, 'agent'), verdict = () => hunt.check({ company: 'Acme', url: ASHBY }).verdict
  assert.equal(verdict(), 'ask')
  hunt.decide(job.id, 'Apply')
  assert.deepEqual([verdict(), hunt.approvedNotSent().length, hunt.openAsks().length], ['go', 1, 0])
  hunt.decide(job.id, null)
  assert.deepEqual([verdict(), hunt.approvedNotSent().length, hunt.openAsks().length], ['ask', 0, 0])
  assert.equal(hunt.decide(job.id, 'Skip').stage, 'skipped')
  assert.equal(hunt.decide(job.id, null).stage, 'saved')
  assert.deepEqual(hunt.jobEvents(job.id).map(e => e.kind), ['saved'])
  hunt.decide(job.id, 'Apply')
  hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' })
  assert.throws(() => hunt.decide(job.id, 'Skip'), /already gone out/)
})
test('answering on a job also answers the question the agent had asked about it', () => {
  const { hunt } = aHunt(), { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  hunt.askApproval(job.id); hunt.decide(job.id, 'Skip')
  assert.equal(hunt.openAsks().length, 0)
})
test('hourly pay has a floor of its own, and the cents are kept', () => {
  const { hunt } = aHunt()
  hunt.setRules({ pay_floor: 87_000, hourly_floor: 42, titles: [] })
  const says = (pay_max: number, pay_per: 'year' | 'hour') => hunt.check({ company: 'Acme', role: 'Nurse', pay_max, pay_per })
  assert.match(says(41.5, 'hour').reasons.join(), /at most 41\.50 an hour and the floor is 42/)
  assert.deepEqual([says(42, 'hour').verdict, says(86_000, 'year').verdict, says(88_000, 'year').verdict], ['go', 'ask', 'go'])
  const listed = (max: number) => fits(hunt, { key: 'k', company: 'A', role: 'Nurse', url: 'u', place: 'Remote', remote: true, posted: null, text: null, pay: { min: 30, max, currency: 'USD', per: 'hour' } })
  assert.deepEqual([listed(41.54).ok, listed(45).ok], [false, true])
  assert.equal(hunt.saveJob({ company: 'Acme', role: 'Nurse', pay_min: 36.5, pay_max: 41.54, pay_per: 'hour' }, 'agent').job.pay_max, 41.54)
  hunt.setRules({ hourly_floor: null })
  assert.equal(says(20, 'hour').verdict, 'go')
})
test('jobs wait on the person when the agent asks or never sends, the ones it asked about first', () => {
  const { hunt } = aHunt(), save = (company: string, fit: 'strong' | 'stretch') => hunt.saveJob({ company, role: 'Engineer', fit, fit_why: 'Because.' }, 'agent').job
  const strong = save('Strong', 'strong'), stretch = save('Stretch', 'stretch'), said = save('Said yes', 'strong')
  assert.equal(hunt.toDecide().rows.length, 0)
  hunt.setRules({ agent_applies: 'asks' }); hunt.askApproval(stretch.id); hunt.decide(said.id, 'Apply')
  assert.deepEqual(hunt.toDecide().rows.map(j => j.company), ['Stretch', 'Strong', 'Said yes'])
  assert.equal(hunt.toDecide().total, 2)
  hunt.setRules({ agent_applies: 'never' })
  const r = hunt.check({ company: 'Strong', role: 'Engineer' })
  assert.equal(r.verdict, 'ask'); assert.match(r.reasons.join(), /sends applications themselves/)
  hunt.log({ job_id: strong.id, kind: 'applied', text: 'You sent it yourself', who: 'you' })
  assert.equal(hunt.toDecide().total, 1)
})
test('rejections are sorted by how far each one got', () => {
  const { hunt } = aHunt()
  const form = sent(hunt, 'Form', 'Engineer'), wrote = sent(hunt, 'Wrote', 'Engineer'), talked = sent(hunt, 'Talked', 'Engineer')
  hunt.log({ job_id: wrote.id, kind: 'reply', text: 'Hello', who: 'agent', needs_reply: false })
  hunt.log({ job_id: talked.id, kind: 'interviewed', text: 'Went well', who: 'agent' })
  for (const j of [talked, wrote, form]) hunt.log({ job_id: j.id, kind: 'rejected', text: `No, ${j.company}`, who: 'agent' })
  const nos = hunt.nos('2026-01-01T00:00:00.000Z', 60, 0)
  assert.deepEqual(nos.rows.map(j => [j.company, j.got_to, j.said]), [['Talked', 'talked', 'No, Talked'], ['Wrote', 'wrote', 'No, Wrote'], ['Form', 'form', 'No, Form']])
  assert.deepEqual(nos.counts, { talked: 1, wrote: 1, form: 1 })
})
test('a job that is here twice becomes one, and nothing written on either is lost', () => {
  const { hunt } = aHunt(), keep = sent(hunt, 'Fernhill', 'Cook', ASHBY), double = hunt.saveJob({ company: 'Fernhill Foods', role: 'Role not recorded', source: 'Email' }, 'agent').job
  const log = (kind: 'applied' | 'reply' | 'rejected', text: string) => hunt.log({ job_id: double.id, kind, text, who: 'agent' })
  hunt.ask({ question: 'Which shift?', why: 'Form', jobs: [double.id] }); log('applied', 'Their email says they have it'); log('reply', 'Can you talk?'); log('rejected', 'Not this time')
  const one = hunt.join(double.id, keep.id, 'agent')
  assert.deepEqual([one.stage, one.role, one.source, one.applied_at, one.proof], ['rejected', 'Cook', 'Email', keep.applied_at, keep.proof])
  assert.deepEqual(hunt.jobEvents(keep.id).filter(e => e.kind !== 'note').map(e => e.kind).sort(), ['applied', 'rejected', 'reply', 'saved'])
  assert.deepEqual(hunt.openAsks().map(a => a.jobs.map(j => j.id)), [[keep.id]])
  assert.throws(() => hunt.job(double.id))
})
test('two different postings can\'t be made one, and the link moves to the job that had none', () => {
  const { hunt } = aHunt(), a = sent(hunt, 'Acme', 'Engineer', ASHBY), b = hunt.saveJob({ company: 'Acme', role: 'Engineer II', url: 'https://jobs.ashbyhq.com/acme/99999999-2222-3333-4444-555555555555' }, 'agent').job, bare = hunt.saveJob({ company: 'Acme', role: 'Eng' }, 'agent').job
  assert.throws(() => hunt.join(a.id, b.id, 'you'), /two postings/)
  assert.throws(() => hunt.join(a.id, a.id, 'you'), /one job/)
  assert.deepEqual([hunt.join(a.id, bare.id, 'you')].map(j => [j.url, j.stage, j.applied_at]), [[ASHBY, 'applied', a.applied_at]])
  assert.equal(hunt.check({ company: 'Acme', url: ASHBY }).verdict, 'stop')
})
test('one posting on two sites is seen by the number both links carry, and can be made one', () => {
  const { hunt } = aHunt(), save = (url: string, role = 'AI Product Builder', company = 'The Fernhill Group') => hunt.saveJob({ company, role, url }, 'agent').job
  const own = 'https://jobs.fernhill.com/us/en/job/26015319/AI-Product-Builder', board = 'https://fernhill.wd5.myworkdayjobs.com/careers/job/Home/AI-Product-Builder_26015319'
  const first = save(own)
  assert.match(hunt.twin('Fernhill Group', 'AI Product Builder', board) ?? '', new RegExp(`job #${first.id}, AI Product Builder, saved from another link`))
  for (const [role, url, company] of [['AI Product Builder', board.replace('26015319', '26015320'), 'Fernhill Group'], ['Cook', board, 'Fernhill Group'], ['AI Product Builder', board, 'Oakline']] as const) assert.equal(hunt.twin(company, role, url), null)
  const other = save(board.replace('26015319', '26015320'))
  assert.throws(() => hunt.join(other.id, first.id, 'agent'), /two postings/)
  const double = save(board)
  assert.deepEqual([hunt.join(double.id, first.id, 'agent')].map(j => [j.id, j.url]), [[first.id, own]])
})
test('a job can be removed, unless a meeting with them is still ahead', () => {
  const { hunt } = aHunt(), a = sent(hunt, 'Acme', 'Engineer', ASHBY), b = hunt.saveJob({ company: 'Oakline', role: 'Driver' }, 'agent').job
  hunt.ask({ question: 'Own a van?', why: 'Form', jobs: [a.id] }); hunt.ask({ question: 'Nights?', why: 'Form', jobs: [a.id, b.id] })
  const m = hunt.book({ title: 'Acme, call', starts: '2026-03-05T11:00', minutes: 30, job_id: a.id, who: 'you' })
  assert.throws(() => hunt.removeJob(a.id), /still booked/)
  hunt.cancelMeeting(m.id, 'Moved', 'you'); hunt.removeJob(a.id)
  assert.throws(() => hunt.job(a.id))
  assert.deepEqual(hunt.openAsks().map(q => q.question), ['Nights?'])
  assert.equal(hunt.check({ company: 'Acme', url: ASHBY }).verdict, 'go')
})
