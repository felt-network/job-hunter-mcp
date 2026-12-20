import assert from 'node:assert/strict'
import { test } from 'node:test'
import { behind, broughtUpToDate, noLongerPosted, posted } from '../src/posted.ts'
import { todayText } from '../src/tools.ts'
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
