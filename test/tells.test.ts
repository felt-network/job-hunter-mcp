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

test('a dash an AI writes and a person seldom types is caught', () => {
  assert.match(tells('I built it in a week — and it worked.').join('\n'), /dash/)
  assert.match(tells('I built it in a week -- and it worked.').join('\n'), /dash/)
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
