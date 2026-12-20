import assert from 'node:assert/strict'
import { test } from 'node:test'
import { passOn, scan } from '../src/boards.ts'
import { firstRules, looser, type Rules } from '../src/rules.ts'
import { todayText } from '../src/tools.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const rules = (r: Partial<Rules>): Rules => ({ ...firstRules('America/Denver'), ...r })
const jobs = (async (u: string | URL | Request) => (String(u).includes('boards-api.greenhouse.io')
  ? Response.json({ jobs: ['Product Engineer', 'Technical Lead'].map((title, i) => ({ id: i + 1, title, absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${i + 1}`, location: { name: 'Remote, US' }, content: 'Build things.' })) })
  : Response.json({}))) as typeof fetch
const told = (hunt: ReturnType<typeof aHunt>['hunt']): string => todayText({ hunt, sync: { status: () => ({ kind: 'none', read_only: [] }) } as never, who: 'agent', dashboard: () => null })
const followed = async () => {
  const h = aHunt()
  h.hunt.setRules({ titles: ['Product Engineer'], pay_floor: 140000 })
  h.hunt.db.prepare('insert into boards (ats, board, company, added_at) values (?,?,?,?)').run('greenhouse', 'acme', 'Acme', h.clock.now)
  const s = await scan(h.hunt, { limit: 20 }, jobs)
  assert.deepEqual(s.found.map(f => f.role), ['Product Engineer'])
  h.clock.now = '2026-03-05T16:00:00.000Z'
  return h
}

test('every way a rule can loosen is named, and tightening one says nothing', () => {
  const was = rules({ pay_floor: 140000, hourly_floor: 65.5, titles: ['Welder'], skip_words: ['senior', 'lead'], places: ['Utah'], remote: 'only', needs_sponsor: 'new', never: ['Acme'] })
  assert.deepEqual(looser(was, rules({ pay_floor: 100000, hourly_floor: null, titles: ['Fitter', 'Welder'], skip_words: ['senior'], places: ['Utah', 'Idaho'], remote: 'any', needs_sponsor: null, never: [] })), [
    'the lowest yearly pay went from $140,000 to $100,000', 'there is no lowest hourly pay any more. It was $65.50', 'new titles to look for: "Fitter"', 'a title with "lead" in it is fine now',
    'new places: "Idaho"', 'it no longer has to be remote', 'they don\'t need a visa sponsored any more', 'these companies are fine now: "Acme"',
  ])
  assert.deepEqual(looser(was, rules({ ...was, titles: [], places: [] })), ['any title will do now', 'anywhere will do now'])
  assert.deepEqual(looser(was, { ...was, pay_floor: 150000, skip_words: ['senior', 'lead', 'junior'], never: ['Acme', 'Birch'] }), [])
  assert.deepEqual(looser(rules({}), was), [])
})
test('a looser rule tells the agent to scan again, and the scan that finds the job ends it', async () => {
  const { hunt } = await followed(), say = await callerOf(hunt, 'rules', jobs)
  assert.doesNotMatch(told(hunt), /LET MORE IN/)
  assert.match(await say({ titles: ['Product Engineer', 'Technical Lead'] }), /^Saved\.\nTHEIR RULES LET MORE IN[^]*- new titles to look for: "Technical Lead"/)
  assert.match(told(hunt), /LET MORE IN[^]*"Technical Lead"/)
  assert.deepEqual((await scan(hunt, { limit: 20 }, jobs)).found.map(f => f.role), ['Technical Lead'])
  assert.doesNotMatch(told(hunt), /LET MORE IN/)
})
test('a list still unread keeps it up, and changing the rule back takes it down', async () => {
  const { hunt, clock } = await followed()
  hunt.setRules({ titles: ['Product Engineer', 'Technical Lead'] })
  hunt.db.prepare('insert into boards (ats, board, company, added_at) values (?,?,?,?)').run('greenhouse', 'birch', 'Birch', clock.now)
  await scan(hunt, { limit: 20, within: -1 }, jobs)
  assert.match(told(hunt), /LET MORE IN/)
  hunt.setRules({ titles: ['Product Engineer'] })
  assert.doesNotMatch(told(hunt), /LET MORE IN/)
})
test('a lower pay brings back what was turned down over pay, and nothing else', async () => {
  const { hunt, clock } = await followed()
  passOn(hunt, ['https://job-boards.greenhouse.io/birch/jobs/5'], 'Tops out at $120K')
  passOn(hunt, ['https://job-boards.greenhouse.io/birch/jobs/6'], 'Wants a commercial license')
  clock.now = '2026-03-06T16:00:00.000Z'; hunt.setRules({ pay_floor: 100000 }); clock.now = '2026-03-07T16:00:00.000Z'
  passOn(hunt, ['https://job-boards.greenhouse.io/birch/jobs/7'], 'Pays $60K')
  const { pay } = hunt.looserNow()
  assert.deepEqual(pay.map(p => p.why), ['Tops out at $120K'])
  assert.match(told(hunt), /passed on earlier, for a reason that mentions pay: "Tops out at \$120K" https:\/\/job-boards/)
})
test('saving a job that was passed on replaces the pass, and one left alone stays passed', async () => {
  const { hunt } = await followed(), at = (n: number) => `https://job-boards.greenhouse.io/birch/jobs/${n}`
  passOn(hunt, [at(5), at(6)], 'Tops out at $120K')
  hunt.saveJob({ company: 'Birch', role: 'Product Engineer', url: at(5), pay_max: 120000 }, 'agent')
  hunt.setRules({ pay_floor: 100000 })
  const passed = (n: number) => hunt.check({ company: 'Birch', role: 'Product Engineer', url: at(n) }).reasons.some(r => r.includes('You passed on this posting'))
  assert.deepEqual([passed(5), passed(6)], [false, true])
  assert.deepEqual(hunt.looserNow().pay.map(p => p.url), [at(6)])
})
test('a first set-up is not a change', () => {
  const { hunt } = aHunt()
  hunt.setRules({ titles: ['Welder'] }); hunt.setRules({ titles: ['Welder', 'Fitter'] })
  assert.deepEqual(hunt.looserNow().what, [])
})
