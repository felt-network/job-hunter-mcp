import assert from 'node:assert/strict'
import { test } from 'node:test'
import { claimDue, claimOpen, claimWeek, contacts, contactsText, easiest, pickFor } from '../src/contacts.ts'
import { contactsCsv } from '../src/import.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const utah = { place: 'Utah', week_starts: 'sun' as const, files_on: 'sun' as const, contacts: 4, page: 'https://jobs.utah.gov/ui/FAQ.html' }
const went = (hunt: ReturnType<typeof aHunt>['hunt'], company: string, at: string, o: { receipt?: boolean, url?: string, pay_per?: 'hour' } = {}) => {
  const id = hunt.saveJob({ company, role: 'Welder', ...(o.url ? { url: o.url } : {}), ...(o.pay_per ? { pay_per: o.pay_per, pay_max: 30 } : {}) }, 'agent').job.id
  hunt.log({ job_id: id, kind: 'applied', text: 'Thank you for applying.', at, who: 'agent' })
  if (o.receipt) hunt.log({ job_id: id, kind: 'receipt', text: 'We got it', at, who: 'agent' })
  return id
}

test('the claim is for the state\'s own last full week, whatever day it starts on', () => {
  assert.deepEqual(claimWeek(utah, '2026-12-20'), { from: '2026-12-13', to: '2026-12-19' })
  assert.deepEqual(claimWeek(utah, '2026-12-19'), { from: '2026-12-06', to: '2026-12-12' }, 'a week that isn\'t over isn\'t claimed')
  assert.deepEqual(claimWeek(utah, '2026-12-23'), { from: '2026-12-13', to: '2026-12-19' })
  const monday = { ...utah, place: 'New York', week_starts: 'mon' as const }
  assert.deepEqual(claimWeek(monday, '2026-12-20'), { from: '2026-12-14', to: '2026-12-20' }, 'filing on the last day of the week is for that week')
  assert.deepEqual(claimWeek({ ...monday, files_on: 'mon' }, '2026-12-21'), { from: '2026-12-14', to: '2026-12-20' })
})

test('an application late on Saturday night counts for that week, by the clock on the person\'s wall', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z')
  went(hunt, 'Acme', '2026-03-08T06:30:00.000Z'); went(hunt, 'Bolt', '2026-03-08T07:30:00.000Z'); went(hunt, 'Cask', '2026-03-01T07:10:00.000Z'); went(hunt, 'Dowel', '2026-03-01T06:50:00.000Z')
  assert.deepEqual(contacts(hunt, '2026-03-01', '2026-03-07').map(c => [c.company, c.date]), [['Cask', '2026-03-01'], ['Acme', '2026-03-07']])
})

test('a contact with nothing to show for it is listed and says so, and a company they had tried before is marked', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z')
  went(hunt, 'Acme', '2026-02-10T18:00:00.000Z'); went(hunt, 'Acme', '2026-03-03T18:00:00.000Z', { url: 'https://acme.test/2', receipt: true }); went(hunt, 'Bolt', '2026-03-04T18:00:00.000Z')
  const rows = contacts(hunt, '2026-03-01', '2026-03-07')
  assert.deepEqual(rows.map(r => [r.company, r.confirmed, r.new_to_them]), [['Acme', true, false], ['Bolt', false, true]])
  const text = contactsText(hunt, '2026-03-01', '2026-03-07')
  assert.match(text, /Acme[^\n]*not their first contact with this company/); assert.match(text, /Bolt[^\n]*nothing shows it arrived/)
  assert.match(contactsCsv(rows), /^Date,Employer,Job,What,How,Link,Employer confirmed it\r\n2026-03-03,Acme,Welder,Applied,Online application,https:\/\/acme.test\/2,Yes\r\n2026-03-04,Bolt,Welder,Applied,Application,,No confirmation saved\r\n$/)
})

test('a company they had only talked to before is not a first contact when they apply there', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z'), id = hunt.saveJob({ company: 'Acme', role: 'Fitter' }, 'agent').job.id
  hunt.log({ job_id: id, kind: 'reply', text: 'Ann asked if they were looking', person: 'Ann', at: '2026-02-10T18:00:00.000Z', who: 'agent' })
  went(hunt, 'Acme', '2026-03-03T18:00:00.000Z'); went(hunt, 'Bolt', '2026-03-04T18:00:00.000Z')
  assert.deepEqual(contacts(hunt, '2026-03-01', '2026-03-07').map(r => [r.company, r.new_to_them]), [['Acme', false], ['Bolt', true]])
})

test('an interview is a contact once, even when it was booked and logged', () => {
  const { hunt, clock } = aHunt(), id = went(hunt, 'Acme', '2026-02-20T18:00:00.000Z')
  const m = hunt.book({ job_id: id, title: 'Acme call', starts: '2026-03-05T18:00:00.000Z', minutes: 30, with_whom: 'Ann', who: 'agent' })
  assert.equal(contacts(hunt, '2026-03-01', '2026-03-07').length, 0, 'one that hasn\'t happened is not a contact')
  clock.now = '2026-03-06T18:00:00.000Z'
  hunt.finishMeeting(m.id, 'done', 'Went well', 'agent')
  assert.deepEqual(contacts(hunt, '2026-03-01', '2026-03-07').map(c => [c.date, c.what, c.how]), [['2026-03-05', 'Interview', 'Interview with Ann']])
})

test('the ones to copy first are confirmed, new, and spread over companies and days', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z')
  for (const [c, d] of [['Acme', '02'], ['Bolt', '02'], ['Cask', '04']] as const) went(hunt, c, `2026-03-${d}T18:00:00.000Z`, { receipt: true, url: `https://${c}.test/1` })
  went(hunt, 'Dowel', '2026-03-05T18:00:00.000Z', { url: 'https://d.test/1' }); went(hunt, 'Eave', '2026-03-06T18:00:00.000Z', { receipt: true, url: 'https://e.test/1', pay_per: 'hour' })
  assert.deepEqual(easiest(contacts(hunt, '2026-03-01', '2026-03-07'), 2).map(c => c.company), ['Acme', 'Cask'])
  assert.deepEqual(easiest(contacts(hunt, '2026-03-01', '2026-03-07'), 9).length, 5)
})

test('a first application goes before a company they had tried already, even one with a receipt', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z')
  went(hunt, 'Acme', '2026-02-10T18:00:00.000Z'); went(hunt, 'Acme', '2026-03-03T18:00:00.000Z', { url: 'https://acme.test/2', receipt: true }); went(hunt, 'Bolt', '2026-03-04T18:00:00.000Z')
  assert.deepEqual(easiest(contacts(hunt, '2026-03-01', '2026-03-07'), 1).map(c => c.company), ['Bolt'])
})

test('nothing about a claim shows until they say they are claiming, and then from the day they can file until they have', async () => {
  const { hunt, clock } = aHunt('2026-03-08T18:00:00.000Z'), today = await callerOf(hunt, 'today'), numbers = await callerOf(hunt, 'insights'), rules = await callerOf(hunt, 'rules')
  went(hunt, 'Acme', '2026-03-03T18:00:00.000Z', { receipt: true })
  assert.equal(claimDue(hunt), null); assert.doesNotMatch(await today({}), /UNEMPLOYMENT/)
  assert.match(await numbers({ contacts_from: 'claim' }), /no claim week[^]*which state pays it/)
  assert.match(await rules({ claiming: utah }), /claiming: Utah, week starts sun, files on sun, 4 contacts a week/)
  assert.match(await today({}), /THEY CAN FILE THEIR UNEMPLOYMENT CLAIM for 2026-03-01 to 2026-03-07[^]*1 logged/)
  const said = await numbers({ contacts_from: 'claim' })
  assert.match(said, /UTAH ASKS FOR 4 A WEEK\. THEY ARE 3 SHORT[^]*jobs\.utah\.gov[^]*never apply to a job just to make the count/); assert.match(said, /THE CLAIM IS THEIRS TO FILE AND SIGN/)
  clock.now = '2026-03-11T18:00:00.000Z'
  assert.match(await today({}), /UNEMPLOYMENT CLAIM for 2026-03-01/, 'missing the day doesn\'t lose the week')
  assert.match(await rules({ claim_filed: '2026-03-08' }), /isn't the last day of a claim week/)
  assert.match(await rules({ claim_filed: '2026-03-07' }), /Noted/)
  assert.equal(claimDue(hunt), null); assert.doesNotMatch(await today({}), /UNEMPLOYMENT/)
  clock.now = '2026-03-15T18:00:00.000Z'
  assert.equal(claimDue(hunt)?.from, '2026-03-08')
  assert.deepEqual(claimOpen(hunt), { from: '2026-03-08', to: '2026-03-14' })
})

test('a week with nothing in it is never filled in', () => {
  assert.match(contactsText(aHunt().hunt, '2026-03-01', '2026-03-07'), /NOTHING IS LOGGED[^]*Never add a contact that isn't in this list/)
})

test('two jobs at one company in a week are one new employer', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z')
  went(hunt, 'Acme', '2026-03-03T18:00:00.000Z'); went(hunt, 'Acme', '2026-03-05T18:00:00.000Z', { url: 'https://acme.test/2' })
  assert.deepEqual(contacts(hunt, '2026-03-01', '2026-03-07').map(c => [c.date, c.new_to_them]), [['2026-03-03', true], ['2026-03-05', false]])
})

test('the page and the agent are given the same contacts, the number the state asks for and two spare', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z')
  for (let i = 0; i < 20; i++) went(hunt, `Firm ${i}`, `2026-03-0${1 + (i % 7)}T18:00:00.000Z`, { receipt: true, url: `https://f${i}.test/1` })
  assert.equal(pickFor(hunt, contacts(hunt, '2026-03-01', '2026-03-07')).length, 12)
  hunt.setRules({ claiming: utah })
  const pick = pickFor(hunt, contacts(hunt, '2026-03-01', '2026-03-07')), text = contactsText(hunt, '2026-03-01', '2026-03-07')
  assert.equal(pick.length, 6); for (const p of pick) assert.ok(text.includes(`${p.company}, Welder`))
  assert.match(text, /Give them that many to copy and two spare[^]*keep every bracket[^]*Don't tell them it's enough/); assert.doesNotMatch(text, /SHORT/)
})

test('an offer they turned down that week is put in front of them, not answered for them', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z'), id = went(hunt, 'Acme', '2026-02-10T18:00:00.000Z')
  hunt.log({ job_id: id, kind: 'offer', text: 'They offered', at: '2026-03-03T18:00:00.000Z', who: 'agent' }); hunt.log({ job_id: id, kind: 'withdrawn', text: 'Said no', at: '2026-03-04T18:00:00.000Z', who: 'you' })
  assert.match(contactsText(hunt, '2026-03-01', '2026-03-07'), /let them answer:\n- 2026-03-03, Acme, Welder: an offer\n- 2026-03-04, Acme, Welder: they pulled out/)
})

test('a person who sends every application themselves is not told an agent sent them', () => {
  const { hunt } = aHunt('2026-03-08T18:00:00.000Z'); went(hunt, 'Acme', '2026-03-03T18:00:00.000Z')
  assert.match(contactsText(hunt, '2026-03-01', '2026-03-07'), /another agent sent any of these/)
  hunt.setRules({ agent_applies: 'never' }); assert.doesNotMatch(contactsText(hunt, '2026-03-01', '2026-03-07'), /another agent/)
})
