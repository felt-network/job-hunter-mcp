import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catches, placeOf } from '../src/text.ts'
import { addBoards, linkOf, scan } from '../src/boards.ts'
import { closeness, sampled, type Text } from '../src/closest.ts'
import { aHunt, answerWith } from './helpers.ts'

const NURSE = 'Registered nurse, nine years. ICU at a county hospital: ventilators, continuous renal replacement, post-op hearts. Charge nurse on nights. BLS, ACLS, CCRN.'
const JOBS = [
  ['School Nurse', 'Care for children during the school day. Keep immunization records. Teach hand washing to the younger classes.'],
  ['Nurse, Cardiac ICU', 'Nights. Ventilators and continuous renal replacement daily. CCRN preferred, ACLS required.'],
  ['Nurse, Med Surg', 'Days. ACLS within six months. Discharge teaching on a busy floor.'],
  ['Aesthetics Nurse', 'Inject fillers at our spa. Sell skin care packages to our members.'],
] as const
const board = { 'boards/mercy': { jobs: JOBS.map(([title, text], id) => ({ id, title, absolute_url: `https://job-boards.greenhouse.io/mercy/jobs/${id}`, location: { name: 'Remote' }, content: `<p>Mercy is a place where neighbors look after neighbors.</p><p>${text}</p>` })) } }

test('with a resume, a scan starts with the jobs that ask for what it has', async () => {
  const { hunt } = aHunt(), get = answerWith(board)
  hunt.setRules({ titles: ['Nurse'] }); hunt.saveResume(NURSE, 'you')
  await addBoards(hunt, ['greenhouse/mercy'], get)
  const r = await scan(hunt, { limit: 10 }, get)
  assert.equal(r.by_resume, true)
  assert.deepEqual(r.found.map(f => f.role).slice(0, 2), ['Nurse, Cardiac ICU', 'Nurse, Med Surg'])
})
test('without one, it keeps the order of their titles and the newest first', async () => {
  const { hunt } = aHunt(), get = answerWith(board)
  hunt.setRules({ titles: ['Nurse'] }); await addBoards(hunt, ['greenhouse/mercy'], get)
  assert.equal((await scan(hunt, { limit: 10 }, get)).by_resume, false)
})
test('a tracking link, an endless word and a company\'s stock paragraph count for nothing, and take no time', () => {
  const job = (key: string, text: string | null, company = key) => ({ key, company, text }), stock = 'We use ventilators as a metaphor.'
  const plain = [job('a', 'Ventilators on nights.'), job('b', 'Payroll and filing.'), job('c', 'Ventilators and filing.'), job('d', 'Payroll on nights.')]
  const m = closeness('Ventilators, nights.', [...plain, job('e', `Payroll. https://x.test/?a=${'Zq9.'.repeat(400)}`), job('f', null)], []), t = Date.now()
  assert.ok(m.get('a')! > m.get('c')! && m.get('c')! > m.get('b')!); assert.equal(m.has('f'), false)
  closeness('Nights.', [job('long', 'x@'.repeat(60_000))], []); assert.ok(Date.now() - t < 1000)
  const many = closeness('Ventilators.', [...plain, ...[1, 2, 3, 4, 5, 6].map(n => job(`s${n}`, `${stock} Job number ${'filing payroll desk phone mail badge'.split(' ')[n - 1]}.`, 'Stock'))], [])
  assert.equal(many.get('s1'), 0)
})
test('the shift is quoted, the night one beside the day one, and a wish for flexible hours too', () => {
  assert.deepEqual(catches('Available Shifts:\n- Day Shift: 4:00 AM - 4:00 PM\n- Night Shift: 4:00 PM - 4:00 AM\nGreat team.'), ['Available Shifts: Day Shift: 4:00 AM - 4:00 PM Night Shift: 4:00 PM - 4:00 AM'])
  assert.deepEqual(catches('Order Selector (Days)\nMust be willing to work regular overnight shifts, weekends and holidays.'), ['Must be willing to work regular overnight shifts, weekends and holidays.'])
  assert.deepEqual(catches('Nights of free housing were given. An integration failed overnight. Join our on-call rotation.'), [])
})
test('of two good fits, the one with nothing missing comes first', () => {
  const { hunt } = aHunt(); hunt.setRules({ agent_applies: 'never' })
  const need = (have: string | null) => [{ ask: '1 year in a warehouse', have, must: true }]
  hunt.saveJob({ company: 'Whole', role: 'Loader', fit: 'good', fit_why: 'x', needs: need('9 years') }, 'agent'); hunt.saveJob({ company: 'Gap', role: 'Loader', fit: 'good', fit_why: 'x', needs: need(null) }, 'agent')
  assert.deepEqual(hunt.toDecide().rows.map(j => j.company), ['Whole', 'Gap'])
})

test('a street address opens directions, a number to dial dials, and a number they call you on is only words', () => {
  assert.deepEqual(placeOf('Food warehouse, 2100 N 39th Ave, Phoenix (side door)'), { kind: 'map', href: 'https://www.google.com/maps/search/?api=1&query=Food%20warehouse%2C%202100%20N%2039th%20Ave%2C%20Phoenix' })
  assert.deepEqual(placeOf('Dial in: (602) 555-0188'), { kind: 'phone', href: 'tel:6025550188' })
  for (const t of ['They call you at 602-555-0188', 'By phone', 'Front desk, 2 people', 'Warehouse on 39th Ave (get the exact address from Ann)', 'Zoom 845 5512 2231 77']) assert.deepEqual(placeOf(t), { kind: 'words' }, t)
  assert.deepEqual(placeOf('https://meet.example.com/x'), { kind: 'link' })
})
test('a posting open for years comes after a fresh one that fits less well, and its number leads back to it', async () => {
  const { hunt } = aHunt(), [a, b, ...rest] = board['boards/mercy'].jobs, get = answerWith({ 'boards/mercy': { jobs: [a, { ...b, first_published: '2021-08-11T00:00:00Z' }, ...rest] } })
  hunt.setRules({ titles: ['Nurse'], per_company: 9 }); hunt.saveResume(NURSE, 'you'); await addBoards(hunt, ['greenhouse/mercy'], get)
  const { found } = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual([found[0]!.role, found.at(-1)!.role], ['Nurse, Med Surg', 'Nurse, Cardiac ICU'])
  assert.equal(linkOf(hunt, found.at(-1)!.no), 'https://job-boards.greenhouse.io/mercy/jobs/1')
  assert.throws(() => linkOf(hunt, 9999), /shown as 9999/)
})
test('one employer under two names is one employer when the job board is the same', async () => {
  const { hunt } = aHunt(), [a] = board['boards/mercy'].jobs, get = answerWith({ 'boards/mercy': { name: 'Mercy', jobs: [a] } }), url = (n: number) => `https://job-boards.greenhouse.io/mercy/jobs/${n}`
  hunt.setRules({ titles: ['Nurse'], per_company: 2 }); const { id } = hunt.saveJob({ company: 'Mercy Health', role: 'Float Nurse', url: url(90) }, 'agent').job
  hunt.log({ job_id: id, kind: 'applied', text: 'Thank you for applying', who: 'agent' })
  assert.match(hunt.check({ company: 'Mercy', role: 'School Nurse', url: url(0) }).reasons.join(), /Already applied to Mercy Health once/)
  assert.equal(hunt.check({ company: 'Northside Mercy', role: 'School Nurse', url: 'https://job-boards.greenhouse.io/other/jobs/1' }).reasons.length, 0)
  await addBoards(hunt, ['greenhouse/mercy'], get); const { found, tried } = await scan(hunt, { limit: 10 }, get)
  assert.deepEqual([found[0]!.company, tried], ['Mercy Health', 1])
  assert.equal(hunt.knownAs('Staffing Partner', url(5)), 'Staffing Partner')
  assert.match(hunt.check({ company: 'Mercy', role: 'School Nurse', url: 'https://mercy.example/jobs/1' }).reasons.join(), /under another name: Mercy Health, Float Nurse/)
})

test('a company that hires on Workday is one employer under its short and its full name, and another brand on that Workday is not', () => {
  const { hunt } = aHunt(), at = (site: string, n: number) => `https://harborlight.wd5.myworkdayjobs.com/en-US/${site}/job/Remote/Nurse_R${n}`
  hunt.setRules({ per_company: 1 }); const { id } = hunt.saveJob({ company: 'Harborlight', role: 'Float Nurse', url: at('careers', 1) }, 'agent').job
  hunt.log({ job_id: id, kind: 'applied', text: 'Thank you for applying', who: 'agent' })
  const ask = (company: string, url: string) => hunt.check({ company, role: 'School Nurse', url }).reasons.join()
  assert.match(ask('Harborlight Insurance Company', at('careers', 2)), /^1 application to Harborlight in the last 180 days, and the limit is 1/)
  assert.equal(ask('Mercy', at('mercy', 3)), '')
  assert.doesNotMatch(ask('Harborlight Insurance Company', 'https://other.wd5.myworkdayjobs.com/careers/job/Remote/Nurse_R4'), /Already applied/)
})

test('two companies with one name are told apart, and one company on one careers page is left alone', async () => {
  const gh = (b: string, n: number) => `https://job-boards.greenhouse.io/${b}/jobs/${n}`, ask = (url: string) => hunt.check({ company: 'Harbor', role: 'Product Engineer', url })
  const { hunt } = aHunt(), sent = (url: string | undefined, role: string, source?: string) => {
    const { id } = hunt.saveJob({ company: 'Harbor', role, ...(url && { url }), ...(source && { source }) }, 'agent').job
    hunt.log({ job_id: id, kind: 'applied', text: 'Thank you for applying', who: 'agent' })
  }
  hunt.setRules({ per_company: 1 }); sent(undefined, 'Support Engineer', 'Workable')
  const first = ask(gh('harborgov', 1))
  assert.equal(first.verdict, 'ask'); assert.match(first.reasons[0]!, /^FIRST, IS IT THE SAME COMPANY\? This posting is on Greenhouse \(harborgov\)\. What went to Harbor before went through Workable\./)
  assert.equal(hunt.shut('Harbor', 'Product Engineer', null, gh('harborgov', 1)), null)
  assert.equal(hunt.shut('Harbor', 'Product Engineer'), 'company at its limit')
  const save = (company: string, other_site?: string) => hunt.saveJob({ company, role: 'Product Engineer', url: gh('harborgov', 1), ...(other_site && { other_site }) }, 'agent')
  assert.throws(() => save('Harbor (harbor.gov)'), /already applied to a company called Harbor/)
  assert.throws(() => save('Harbor (harbor.gov)', 'https://www.harbor.gov/jobs'), /the same website, so this is the same company/)
  assert.throws(() => save('Harbor (harbor.gov)', 'people@mail.harbor.gov'), /the same website/)
  for (const form of ['noreply@candidates.workablemail.com', 'https://apply.workable.com/harbor', 'us.greenhouse-mail.io']) assert.throws(() => save('Harbor (harbor.gov)', form), /runs job forms or email/)
  assert.equal(ask(gh('harborgov', 1)).verdict, 'ask')
  const { job } = save('Harbor (harbor.gov)', 'harborcalendars.com')
  assert.match(hunt.jobEvents(job.id).map(e => e.text).join(), /Saved as a different company from the Harbor applied to on .*: this one is harbor\.gov, that one is harborcalendars\.com\./)
  for (const n of [1, 2]) assert.deepEqual([ask(gh('harborgov', n)).verdict, ask(gh('harborgov', n)).reasons], ['go', []])
  assert.equal(hunt.saveJob({ company: 'Harbor', role: 'Data Engineer', url: gh('harborgov', 3) }, 'agent').job.company, 'Harbor (harbor.gov)')
  assert.equal(hunt.check({ company: 'Harbor', role: 'Product Engineer' }).verdict, 'stop')
})
test('a job already saved can be told apart later, and only with both websites', () => {
  const { hunt } = aHunt(), one = hunt.saveJob({ company: 'Relay', role: 'Support Engineer', source: 'Ashby' }, 'agent').job, two = hunt.saveJob({ company: 'Relay', role: 'Product Engineer', url: 'https://job-boards.greenhouse.io/relay9/jobs/9' }, 'agent').job
  hunt.log({ job_id: one.id, kind: 'applied', text: 'Thank you for applying', who: 'agent' })
  assert.throws(() => hunt.changeJob(two.id, { company: 'Relay (relay.example)' }), /already applied to a company called Relay/)
  assert.equal(hunt.changeJob(two.id, { company: 'Relay (relay.example)', other_site: 'relaybank.example' }).company, 'Relay (relay.example)')
  assert.equal(hunt.elsewhere('Relay (relay.example)', two.url), null)
})
test('a company is the same one when anything went through this careers page, or nobody wrote down where it went', () => {
  const { hunt } = aHunt(), url = (b: string, n: number) => `https://job-boards.greenhouse.io/${b}/jobs/${n}`
  for (const [company, where, source] of [['Same', url('same', 5), null], ['Moved', url('moved', 6), null], ['Unsaid', null, 'Wellfound'], ['Named', null, 'Greenhouse']] as const) {
    const { id } = hunt.saveJob({ company, role: 'Support Engineer', ...(where && { url: where }), ...(source && { source }) }, 'agent').job
    hunt.log({ job_id: id, kind: 'applied', text: 'Thank you for applying', who: 'agent' })
  }
  assert.deepEqual([hunt.elsewhere('Same', url('same', 1)), hunt.elsewhere('Unsaid', url('unsaid', 1)), hunt.elsewhere('Named', url('named', 1)), hunt.elsewhere('Nobody', url('nobody', 1))], [null, null, null, null])
  assert.equal(hunt.elsewhere('Moved', url('moved2', 1))?.there, 'Greenhouse (moved)')
})

test('a scan keeps only the postings closeness reads, and the ranking comes out the same as from every posting', () => {
  const blurb = (c: string, i: number) => `${c} builds tools. Role ${i} works on ${['agents', 'payments', 'search', 'react', 'kotlin', 'warehouses'][i % 6]} and ${['typescript', 'java', 'go', 'python'][i % 4]}.\nWe value care.`
  const all: Text[] = ['Acme', 'Bolt', 'Crow'].flatMap(c => Array.from({ length: 30 }, (_, i) => ({ key: `${c}-${i}`, company: c, text: i % 7 === 3 ? null : blurb(c, i) })))
  const wanted = [all[4]!, all[17]!, all[33]!, all[62]!]
  const kept = new Map<string, Text[]>(); sampled(kept, all.slice(0, 40)); sampled(kept, all.slice(40))
  assert.ok([...kept.values()].every(k => k.length <= 12)); assert.ok([...kept.values()].flat().length < all.length / 2)
  assert.deepEqual(closeness('I build agents in typescript and react.', wanted, [...kept.values()].flat()), closeness('I build agents in typescript and react.', wanted, all))
})
