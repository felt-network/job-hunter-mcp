import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aHunt, answerWith } from './helpers.ts'
import { callerOf } from './caller.ts'

const id = (n: number) => `${n}1111111-2222-3333-4444-555555555555`
const job = (n: number, title: string) => ({ id: id(n), title, jobUrl: `https://jobs.ashbyhq.com/acme/${id(n)}`, location: 'Remote', isRemote: true, workplaceType: 'Remote', descriptionPlain: `${title} work`, isListed: true, publishedAt: '2026-03-01T00:00:00Z' })

test('a scan asked for while another is running on the same hunt is refused, not stacked, and the next one after it runs', async () => {
  const on = aHunt()
  on.hunt.setRules({ remote: 'only', pay_floor: 100000, per_company: 9, titles: ['Product Engineer'] })
  on.hunt.db.prepare('insert into boards (ats, board, company, added_at) values (?, ?, ?, ?)').run('ashby', 'acme', 'Acme', on.hunt.now().toISOString())
  let open!: () => void
  const gate = new Promise<void>((r) => { open = r }), asked: string[] = []
  const answer = answerWith({ 'posting-api/job-board/acme': { jobs: [job(1, 'Product Engineer')] }, 'non-user-graphql': { data: { jobPosting: { title: 'Any', descriptionHtml: '', applicationForm: { sections: [] } } } } })
  const slow = (async (url: string | URL | Request, init?: RequestInit) => { asked.push(String(url)); if (String(url).includes('posting-api/job-board/acme')) await gate; return answer(url, init) }) as typeof fetch
  const first = await callerOf(on.hunt, 'scan_boards', slow), second = await callerOf(on.hunt, 'scan_boards', slow)
  const running = first({})
  while (!asked.some(u => u.includes('posting-api/job-board/acme'))) await new Promise(r => setTimeout(r, 5))
  const refused = await second({})
  assert.match(refused, /A SCAN IS ALREADY RUNNING/)
  assert.match(refused, /done within about \d+ seconds/)
  assert.match(refused, /undecided: true/)
  assert.equal(asked.filter(u => u.includes('posting-api/job-board/acme')).length, 1)
  open()
  assert.match(await running, /Read 1 boards/)
  assert.doesNotMatch(await second({ again: true }), /ALREADY RUNNING/)
})

test('the agent whose scan answer never reached it sees what that scan found by asking for what is undecided', async () => {
  const on = aHunt()
  on.hunt.setRules({ remote: 'only', pay_floor: 100000, per_company: 9, titles: ['Product Engineer'] })
  on.hunt.db.prepare('insert into boards (ats, board, company, added_at) values (?, ?, ?, ?)').run('ashby', 'acme', 'Acme', on.hunt.now().toISOString())
  const answer = answerWith({ 'posting-api/job-board/acme': { jobs: [job(1, 'Product Engineer')] }, 'non-user-graphql': { data: { jobPosting: { title: 'Any', descriptionHtml: '', applicationForm: { sections: [] } } } } })
  await (await callerOf(on.hunt, 'scan_boards', answer))({})
  assert.match(await (await callerOf(on.hunt, 'scan_boards', answer))({ undecided: true }), /Acme, Product Engineer/)
})
