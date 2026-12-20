import assert from 'node:assert/strict'
import { test } from 'node:test'
import { behind, broughtUpToDate, noLongerPosted, posted, unseen } from '../src/posted.ts'
import { todayText } from '../src/tools.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const OLD = 'Sam Lee, product engineer. Four years at Northwind, then two at a small startup in Boise.', NEW = `${OLD} Now founder of Lakeside.`
const told = (hunt: Parameters<typeof posted>[0]) => todayText({ hunt, sync: { status: () => ({ kind: 'none', read_only: [] }) } as never, who: 'agent', dashboard: () => null })
test('a profile falls behind when the resume changes, and catches up when it is updated', () => {
  const { hunt, clock } = aHunt(), names = () => behind(hunt).map(p => p.name)
  hunt.saveResume(OLD, 'you'); clock.now = '2026-03-05T16:00:00.000Z'
  broughtUpToDate(hunt, [{ name: 'Wellfound', url: 'https://wellfound.com/u/sam' }, { name: 'LinkedIn' }])
  assert.deepEqual(names(), []); assert.doesNotMatch(told(hunt), /OLD RESUME/)
  clock.now = '2026-03-09T16:00:00.000Z'; hunt.saveResume(NEW, 'you')
  assert.deepEqual(names(), ['LinkedIn', 'Wellfound'])
  assert.match(told(hunt), /OLD RESUME[^]*Wellfound: https:\/\/wellfound\.com\/u\/sam, last matched/)
  clock.now = '2026-03-09T17:00:00.000Z'; broughtUpToDate(hunt, [{ name: 'wellfound' }])
  assert.deepEqual(names(), ['LinkedIn'])
  assert.equal(posted(hunt).find(p => p.name === 'Wellfound')!.url, 'https://wellfound.com/u/sam')
})
test('saving the same resume again leaves every profile up to date', () => {
  const { hunt, clock } = aHunt()
  hunt.saveResume(OLD, 'you'); clock.now = '2026-03-05T16:00:00.000Z'; broughtUpToDate(hunt, [{ name: 'Indeed' }])
  clock.now = '2026-03-06T16:00:00.000Z'; hunt.saveResume(`  ${OLD}\n`, 'you')
  assert.deepEqual(behind(hunt), [])
})
test('one found out of date is kept as out of date until it is fixed', () => {
  const { hunt } = aHunt()
  hunt.saveResume(OLD, 'you'); broughtUpToDate(hunt, [{ name: 'Arc', old: true }])
  assert.deepEqual(behind(hunt).map(p => p.name), ['Arc']); assert.match(told(hunt), /Arc, checked, and out of date/)
  broughtUpToDate(hunt, [{ name: 'Arc' }]); assert.deepEqual(behind(hunt), [])
})
test('a profile they closed is forgotten, and a link that is not one is refused', () => {
  const { hunt } = aHunt()
  broughtUpToDate(hunt, [{ name: 'Indeed' }])
  assert.equal(noLongerPosted(hunt, 'indeed'), true); assert.deepEqual(posted(hunt), []); assert.equal(noLongerPosted(hunt, 'Indeed'), false)
  assert.throws(() => broughtUpToDate(hunt, [{ name: 'Indeed', url: 'javascript:alert(1)' }]), /not a web address/)
})

test('a site they applied through that keeps a profile is named until somebody says what it shows', async () => {
  const { hunt, clock } = aHunt(), profiles = await callerOf(hunt, 'answers')
  const apply = (company: string, source: string | undefined, url?: string) => { const id = hunt.saveJob({ company, role: `Engineer ${clock.now}`, ...(source ? { source } : {}), ...(url ? { url } : {}) }, 'agent').job.id; hunt.log({ job_id: id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }) }
  apply('Alder', 'Dice'); apply('Birch', 'Dice.com'); apply('Cedar', undefined, 'https://www.dice.com/job-detail/1'); apply('Insight Global', 'company site'); apply('Elm', 'Greenhouse', 'https://job-boards.greenhouse.io/elm/jobs/1')
  hunt.saveJob({ company: 'Fir', role: 'Engineer', source: 'Wellfound' }, 'agent')
  assert.deepEqual(unseen(hunt), [{ name: 'Dice', sent: 3 }, { name: 'Insight Global', sent: 1 }], 'three ways of saying Dice are one site; a saved job is not an application')
  assert.doesNotMatch(told(hunt), /KEEPS A PROFILE/, 'with no resume saved there is nothing to put beside it')
  hunt.saveResume(OLD, 'you')
  assert.match(told(hunt), /Dice \(3 sent\), Insight Global \(1 sent\)/)
  assert.match(await profiles({ op: 'profiles', profiles: [{ name: 'Dice' }, { name: 'Insight Global', closed: true }] }), /Nobody has said who saw Dice\./)
  clock.now = '2026-03-05T16:00:00Z'; assert.deepEqual(unseen(hunt).map(u => u.name), ['Dice', 'Insight Global'], 'a refused answer settles nothing, for either of them, and both are still there the next day')
  const said = await profiles({ op: 'profiles', profiles: [{ name: 'Dice', old: true }, { name: 'Insight Global', closed: true }] })
  assert.doesNotMatch(said, /KEEPS A PROFILE/); assert.deepEqual(unseen(hunt), [], 'one seen and old, one they do not have: both are settled')
  assert.match(told(hunt), /STILL SHOW THE OLD RESUME/, 'the empty one is now a thing to fix')
  clock.now = '2026-04-04T16:00:00Z'; apply('Insight Global', 'company site'); assert.deepEqual(unseen(hunt), [], 'saying they have none there is remembered')
  broughtUpToDate(hunt, [{ name: 'Insight Global' }]); assert.deepEqual(posted(hunt).map(p => p.name), ['Dice', 'Insight Global'])
})

test('a company that shares a name with a site, or a staffing firm hiring for itself, is not taken for the site', () => {
  const { hunt } = aHunt()
  for (const [company, url] of [['Braintrust', 'https://job-boards.greenhouse.io/braintrust/jobs/2'], ['Arc', 'https://jobs.ashbyhq.com/arc/3'], ['Monster', 'https://www.monsterenergy.com/careers/4'], ['Aya Healthcare', 'https://job-boards.greenhouse.io/ayahealthcare/jobs/5']] as const) hunt.log({ job_id: hunt.saveJob({ company, role: 'Engineer', url }, 'agent').job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' })
  assert.deepEqual(unseen(hunt), [])
})
