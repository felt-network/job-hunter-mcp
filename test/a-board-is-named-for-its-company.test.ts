import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aHunt } from './helpers.ts'

const sent = (hunt: ReturnType<typeof aHunt>['hunt'], company: string, role: string, url?: string) => {
  const { job } = hunt.saveJob({ company, role, ...(url ? { url } : {}) }, 'agent')
  return hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }).job
}
const BOLT = 'https://job-boards.greenhouse.io/stackblitz/jobs/4111216009'

test('a posting on a board named for a company they applied to under that name is the same company', () => {
  const { hunt } = aHunt()
  sent(hunt, 'StackBlitz', 'Staff Applied AI Engineer')
  const said = JSON.stringify(hunt.check({ company: 'Bolt.new', role: 'Staff Applied AI Engineer', url: BOLT }))
  assert.match(said, /Already applied to StackBlitz/)
  assert.match(hunt.sentThere(hunt.knownAs('Bolt.new', BOLT)) ?? '', /Staff Applied AI Engineer/)
})

test('a job already saved on that board under its other name does not hide the application', () => {
  const { hunt } = aHunt()
  sent(hunt, 'StackBlitz', 'Staff Applied AI Engineer')
  const { job } = hunt.saveJob({ company: 'Bolt.new', role: 'Senior Applied AI Engineer', url: 'https://job-boards.greenhouse.io/stackblitz/jobs/4005254009' }, 'agent')
  hunt.db.prepare('update jobs set company = ?, company_key = ? where id = ?').run('Bolt.new', 'boltnew', job.id)
  assert.equal(hunt.knownAs('Bolt.new', BOLT), 'StackBlitz')
  assert.match(JSON.stringify(hunt.check({ company: 'Bolt.new', role: 'Staff Applied AI Engineer', url: BOLT })), /Already applied to StackBlitz/)
})

test('a name already told apart by its website keeps its own history', () => {
  const { hunt } = aHunt()
  sent(hunt, 'Braintrust', 'Full Stack Engineer')
  const url = 'https://jobs.ashbyhq.com/Braintrust/11111111-2222-3333-4444-555555555555'
  assert.equal(hunt.knownAs('Braintrust (braintrust.dev)', url), 'Braintrust (braintrust.dev)')
})

test('a board whose name matches nothing they applied to changes nothing', () => {
  const { hunt } = aHunt()
  sent(hunt, 'StackBlitz', 'Staff Applied AI Engineer')
  const said = JSON.stringify(hunt.check({ company: 'Honeycomb', role: 'Staff AI Engineer', url: 'https://job-boards.greenhouse.io/honeycomb/jobs/5020716008' }))
  assert.doesNotMatch(said, /Already applied/)
  assert.equal(hunt.knownAs('Honeycomb', 'https://job-boards.greenhouse.io/honeycomb/jobs/5020716008'), 'Honeycomb')
})
