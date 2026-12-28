import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corners, cornersDue, keepCorner, openedCorner } from '../src/corners.ts'
import { todayText } from '../src/tools.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const names = (hunt: Parameters<typeof corners>[0]) => corners(hunt).map(c => c.site)
test('a skill on the resume brings the job site for it, the one they say most first', () => {
  const { hunt } = aHunt()
  assert.deepEqual(names(hunt), [], 'nothing is known about them yet')
  hunt.saveResume('Sam Lee, engineer. Led the accessibility program and wrote the accessibility guide, WCAG 2.2. Four years of Ruby on Rails and React at a bank.', 'the person')
  assert.deepEqual(names(hunt), ['A11yJobs', 'Rails Job Board'])
  assert.equal(corners(hunt)[1]!.why, 'Ruby on Rails')
})
test('a kind of work counts only when it is work they are looking for', () => {
  const { hunt } = aHunt()
  hunt.saveResume('Built scheduling software used by every nurse, teacher and line cook in the county. TypeScript, Postgres, ten years.', 'the person')
  assert.deepEqual(names(hunt), [])
  hunt.setRules({ titles: ['Line Cook', 'Sous Chef'] })
  assert.deepEqual(names(hunt), ['Poached', 'Culinary Agents'])
})
test('sites that only list American jobs are not offered to someone in Leeds', () => {
  const { hunt } = aHunt()
  hunt.setRules({ time_zone: 'Europe/London', places: ['Leeds, UK'], titles: ['Registered Nurse', 'Copywriter'] })
  assert.deepEqual(names(hunt), ['Mediabistro'])
})
test('one that was opened rests for a week, and those never opened come first', () => {
  const { hunt, clock } = aHunt(), due = () => cornersDue(hunt).map(c => c.site)
  hunt.saveResume('Sam Lee. Elixir, Elixir, Elixir and Phoenix, then Ruby on Rails, then one year of Python at a school district.', 'the person')
  assert.deepEqual(due(), ['Elixir Jobs', 'Rails Job Board', 'Python Job Board'])
  assert.equal(openedCorner(hunt, 'elixir jobs'), 'Elixir Jobs'); assert.equal(openedCorner(hunt, 'Nowhere Jobs'), null)
  assert.deepEqual(due(), ['Rails Job Board', 'Python Job Board'])
  clock.now = '2026-03-12T16:00:00.000Z'
  assert.deepEqual(due(), ['Rails Job Board', 'Python Job Board', 'Elixir Jobs'])
})
test('a job saved from one of them says it was opened that day', () => {
  const { hunt } = aHunt()
  hunt.saveResume('Sam Lee. Ruby on Rails and Postgres for four years, then React for three at two small companies.', 'the person')
  hunt.saveJob({ company: 'Acme', role: 'Rails Engineer', source: 'Rails job board' }, 'agent')
  assert.deepEqual(cornersDue(hunt), []); assert.ok(corners(hunt)[0]!.opened_at)
})
test('the agent is told which were never opened, and who may open them', () => {
  const { hunt } = aHunt()
  hunt.saveResume('Sam Lee. Ruby on Rails and Postgres for four years, then React for three at two small companies.', 'the person')
  const said = todayText({ hunt, sync: { status: () => ({ kind: 'none', read_only: [] }) } as never, who: 'agent', dashboard: () => null })
  assert.match(said, /JOB SITES FOR WHAT THEY DO[^]*Rails Job Board, for Ruby on Rails: https:\/\/jobs\.rubyonrails\.org\/ NEVER OPENED/)
  assert.match(said, /asks whether you're human, leave it to them/)
})
test('a site whose terms bar programs from collecting its jobs is handed to the person, never listed for the agent to open', () => {
  const { hunt } = aHunt(), said = () => todayText({ hunt, sync: { status: () => ({ kind: 'none', read_only: [] }) } as never, who: 'agent', dashboard: () => null })
  hunt.saveResume('Sam Lee. Four years building e-learning software for colleges, then two years at a bank in Provo.', 'the person')
  assert.deepEqual(corners(hunt).map(c => [c.site, c.theirs]), [['EdTechJobs', true]])
  assert.match(said(), /JOB SITES ONLY THE PERSON MAY OPEN[^]*EdTechJobs, for education technology: https:\/\/edtechjobs\.io\/ NEVER LOOKED AT/)
  assert.match(said(), /don't open, fetch or search them[^]*looked: \["EdTechJobs"\]/)
  assert.doesNotMatch(said(), /open each one below now/)
  hunt.saveResume('Sam Lee. Four years building e-learning software in Ruby on Rails, then two years at a bank in Provo.', 'the person')
  const [mine, theirs] = said().split('JOB SITES ONLY THE PERSON MAY OPEN')
  assert.match(mine!, /open each one below now[^]*Rails Job Board/); assert.doesNotMatch(mine!, /edtechjobs/)
  assert.match(theirs!, /edtechjobs\.io/)
})
test('a site they say is not for them stays away, and Undo brings it back', async () => {
  const { hunt, clock } = aHunt(), scan = await callerOf(hunt, 'scan_boards')
  hunt.saveResume('Sam Lee. Elixir for six years. Languages: Elixir, TypeScript, Python, SQL. Built billing and scheduling for clinics.', 'the person')
  assert.deepEqual(names(hunt), ['Elixir Jobs', 'Python Job Board'])
  assert.match(await scan({ remove: ['python job board'] }), /Python Job Board won't come up again/)
  clock.now = '2026-04-20T16:00:00.000Z'
  assert.deepEqual(names(hunt), ['Elixir Jobs'])
  assert.equal(keepCorner(hunt, 'Python Job Board', true), 'Python Job Board'); assert.equal(keepCorner(hunt, 'Nowhere Jobs', false), null)
  assert.deepEqual(names(hunt), ['Elixir Jobs', 'Python Job Board'])
})
