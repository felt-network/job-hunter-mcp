import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aHunt, answerWith } from './helpers.ts'
import { callerOf } from './caller.ts'

const id = (n: number) => `${n}1111111-2222-3333-4444-555555555555`
const job = (n: number, title: string, says: string, more: object = {}) => ({ id: id(n), title, jobUrl: `https://jobs.ashbyhq.com/acme/${id(n)}`, location: 'Remote', isRemote: true, workplaceType: 'Remote', descriptionPlain: says, isListed: true, publishedAt: '2026-03-01T00:00:00Z', ...more })
const scanning = async (jobs: object[], on = aHunt()) => {
  on.hunt.setRules({ remote: 'only', pay_floor: 100000, per_company: 9 }); on.hunt.db.prepare('insert into boards (ats, board, company, added_at) values (?, ?, ?, ?)').run('ashby', 'acme', 'Acme', on.hunt.now().toISOString())
  return await callerOf(on.hunt, 'scan_boards', answerWith({ 'posting-api/job-board/acme': { jobs }, 'non-user-graphql': { data: { jobPosting: { title: 'Any', descriptionHtml: '', applicationForm: { sections: [] } } } } }))
}
const named = (text: string) => [...text.matchAll(/^\[p\d+\] Acme, (.+)$/gm)].map(m => m[1])

test('a job is found by what it says, whatever its title, and the one that says the most comes first', async () => {
  const say = await scanning([job(1, 'Builder Experience Lead', 'You work through coding agents.  You keep our design system.'), job(2, 'Workflow Tinkerer', 'Coding agent work, a Design-System and accessibility.'), job(3, 'Accountant', 'Month end close.')])
  const text = await say({ words: ['coding agent', 'design system', 'accessibility'] })
  assert.deepEqual(named(text), ['Workflow Tinkerer', 'Builder Experience Lead'])
  assert.match(text, /\+ SAYS: coding agent; design system; accessibility/)
})
test('one shared word is not enough when several were given, and is when only one was', async () => {
  const jobs = [job(1, 'Brand Manager', 'Own our design system launch.')]
  assert.deepEqual(named(await (await scanning(jobs))({ words: ['design system', 'coding agents'] })), [])
  assert.deepEqual(named(await (await scanning(jobs))({ words: ['design system'] })), ['Brand Manager'])
})
test('a word inside another word does not count', async () => {
  assert.deepEqual(named(await (await scanning([job(1, 'Chemist', 'Handle reactive compounds.')]))({ words: ['react'] })), [])
})
test('their place, pay and skipped words still rule a job out', async () => {
  const on = aHunt(); on.hunt.setRules({ skip_words: ['intern'] })
  const says = 'coding agents and a design system', say = await scanning([job(1, 'Tools Lead', says, { location: 'Berlin, Germany', isRemote: false, workplaceType: 'OnSite' }), job(2, 'Tools Intern', says), job(3, 'Tools Helper', says, { compensation: { compensationTierSummary: '$50K – $60K', scrapeableCompensationSalarySummary: '$50K - $60K' } }), job(4, 'Tools Builder', says)], on)
  assert.deepEqual(named(await say({ words: ['coding agents', 'design system'] })), ['Tools Builder'])
})
test('a search by words does not count as the day\'s scan, and what it showed is still to decide', async () => {
  const on = aHunt(), say = await scanning([job(1, 'Tools Builder', 'coding agents and a design system')], on), before = on.hunt.setting('rules_scanned')
  await say({ words: ['coding agents', 'design system'] })
  assert.equal(on.hunt.setting('rules_scanned'), before)
  assert.deepEqual(named(await say({ undecided: true })), ['Tools Builder'])
})
test('when titles find little, the agent is told to search by what they do', async () => {
  const on = aHunt(); on.hunt.saveResume('Dana Fox\nProduct engineer. Coding agents and design systems.', 'you')
  const say = await scanning([job(1, 'Tools Builder', 'coding agents')], on)
  assert.match(await say({}), /FEW NEW ONES BY TITLE/)
  assert.doesNotMatch(await say({ words: ['coding agents'] }), /FEW NEW ONES BY TITLE/)
})
test('when titles find little, the words offered are from their resume, the rarest in these postings first', async () => {
  const on = aHunt(); on.hunt.saveResume('Dana Fox\nEngineer. React, Elixir and Postgres.', 'you')
  const jobs = [job(1, 'Tools Builder', 'React and Java.'), job(2, 'Web Builder', 'React and Postgres.'), job(3, 'Data Builder', 'React, Postgres and Elixir.'), job(4, 'UI Builder', 'React.')]
  const hint = /FEW NEW ONES BY TITLE[^\n]*/.exec(await (await scanning(jobs, on))({}))![0]
  assert.match(hint, /"Elixir", "Postgres", "React"/)
  assert.doesNotMatch(hint, /Java/)
})
test('a kind of work they never named is marked, and one they did name is not', async () => {
  const says = 'coding agents and a design system', text = await (await scanning([job(1, 'Sales Engineer', says), job(2, 'Senior Product Engineer', says)]))({ words: ['coding agents', 'design system'] })
  const block = (title: string) => text.slice(text.indexOf(`Acme, ${title}`)).split('\n\n')[0]!
  assert.match(block('Sales Engineer'), /A TITLE THEY HAVEN'T NAMED/)
  assert.doesNotMatch(block('Senior Product Engineer'), /HAVEN'T NAMED/)
})
test('a company they never want, and a posting already turned down, stay away however much it says', async () => {
  const says = 'coding agents and a design system', words = ['coding agents', 'design system'], on = aHunt(), say = await scanning([job(1, 'Tools Builder', says)], on)
  const no = /\[(p\d+)\]/.exec(await say({ words }))![1]!
  await say({ pass: [{ postings: [no], why: 'not their work' }] })
  assert.deepEqual(named(await say({ words })), [])
  const other = aHunt(); other.hunt.setRules({ never: ['Acme'] })
  assert.deepEqual(named(await (await scanning([job(1, 'Tools Builder', says)], other))({ words })), [])
})
