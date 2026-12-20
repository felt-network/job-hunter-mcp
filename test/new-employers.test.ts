import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aHunt, answerWith } from './helpers.ts'
import { callerOf } from './caller.ts'

const post = (company: string, n: number) => ({ id: `${n}1111111-2222-3333-4444-555555555555`, title: 'Product Engineer', jobUrl: `https://jobs.ashbyhq.com/${company}/${n}1111111-2222-3333-4444-555555555555`, location: 'Remote', isRemote: true, workplaceType: 'Remote', descriptionPlain: 'Build the product.', isListed: true, publishedAt: '2026-03-01T00:00:00Z' })
const following = async () => {
  const { hunt } = aHunt()
  for (const [board, company] of [['acme', 'Acme'], ['birch', 'Birch']] as const) hunt.db.prepare('insert into boards (ats, board, company, added_at) values (?, ?, ?, ?)').run('ashby', board, company, hunt.now().toISOString())
  const before = hunt.saveJob({ company: 'Acme', role: 'Support Lead' }, 'agent').job.id
  return { hunt, before, say: await callerOf(hunt, 'scan_boards', answerWith({ 'posting-api/job-board/acme': { jobs: [post('acme', 1)] }, 'posting-api/job-board/birch': { jobs: [post('birch', 2)] }, 'non-user-graphql': { data: { jobPosting: { title: 'Any', descriptionHtml: '', applicationForm: { sections: [] } } } } })) }
}
const shown = (text: string) => [...text.matchAll(/^\[p\d+\] (\w+), /gm)].map(m => m[1]).sort()

test('asked for new employers, it leaves out one they applied to and says how many that was', async () => {
  const { hunt, before, say } = await following()
  hunt.log({ job_id: before, kind: 'applied', text: 'Thank you for applying', who: 'agent' })
  const text = await say({ new_employers: true })
  assert.deepEqual(shown(text), ['Birch'])
  assert.match(text, /1 at an employer they have been in touch with/)
})
test('a job that was only saved there does not make an employer old', async () => {
  assert.deepEqual(shown(await (await following()).say({ new_employers: true })), ['Acme', 'Birch'])
})
test('a posting shown earlier and still undecided is left out too, and is there again without the filter', async () => {
  const { hunt, before, say } = await following()
  assert.deepEqual(shown(await say({})), ['Acme', 'Birch'])
  hunt.log({ job_id: before, kind: 'applied', text: 'Thank you for applying', who: 'agent' })
  assert.deepEqual(shown(await say({ new_employers: true })), ['Birch'])
  assert.deepEqual(shown(await say({})), ['Acme', 'Birch'])
})
test('it does not count as the day\'s scan', async () => {
  const { hunt, say } = await following(), was = hunt.setting('rules_scanned')
  await say({ new_employers: true })
  assert.equal(hunt.setting('rules_scanned'), was)
  await say({})
  assert.notEqual(hunt.setting('rules_scanned'), was)
})
for (const kind of ['reply', 'interviewed'] as const) test(`an employer they only had a ${kind} with, and never applied to, is left out`, async () => {
  const { hunt, before, say } = await following()
  hunt.log({ job_id: before, kind, text: 'Ann called about a job', person: 'Ann', who: 'agent' })
  assert.deepEqual(shown(await say({ new_employers: true })), ['Birch'])
})
