import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tells } from '../src/text.ts'

test('words that name a gap the reader never asked about are caught, so the agent sells what the person has. Imprivata 2026-12-22 went out with "rather than a PM title" in it', () => {
  for (const said of [
    'My product experience comes from founding rather than a PM title.',
    'Kubernetes would be new to me.',
    'React Native is not on my resume, but I learn fast.',
    'I have never held a manager title.',
    'I haven\'t used Go in production.',
  ]) assert.match(tells(said).join('\n'), /names something they lack/, said)
})

test('an honest no to a question that asks about that experience stays, so the check never teaches an agent to dodge or fake a yes. rue 2026-12-22, from G2\'s "experience selling data to AI labs?"', () => {
  assert.deepEqual(tells('No. I haven\'t sold data to AI labs; I have built the agents that use it.', 'Do you have experience selling data to AI labs?'), [])
  assert.deepEqual(tells('No, I have never held a manager title.', 'Have you managed a team before?'), [])
  assert.match(tells('I haven\'t used Go in production.', 'Why do you want to work here?').join('\n'), /keep the honest answer/)
})

test('a long dash is one person\'s taste, not a rule for everyone, so the public check leaves it alone', () => {
  assert.deepEqual(tells('I built it in a week — and it worked.'), [])
})

test('plain words about what the person has done come back with nothing to fix', () => {
  for (const said of [
    'I founded Friday, an AI assistant for small business owners, and co-founded Magic, where the first customer paid in the first week.',
    'Every commit runs lint and the tests it affects before it lands.',
    'I have led product as a founder at two companies.',
    'Remote - US',
    'Built a 3-5 person team in 2019.',
  ]) assert.deepEqual(tells(said), [], said)
})
