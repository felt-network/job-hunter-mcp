import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readBoard } from '../src/boards.ts'

const paragraph = '<p>You will <strong>own</strong> the roadmap &amp; ship with <em>design</em>.</p><ul><li>Lead the work</li><li>Write the evals</li></ul>'
const board = (n: number) => JSON.stringify({ jobs: Array.from({ length: n }, (_, i) => ({ id: i, title: `Engineer ${i}`, absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${i}`, location: { name: 'Remote' }, updated_at: '2026-12-01T00:00:00Z', content: paragraph.repeat(120).replace(/</g, '&lt;').replace(/>/g, '&gt;') })) })

test('reading a big board gives the dashboard turns all through it, not one long freeze at the end', async () => {
  const body = board(900), get = (async () => new Response(body, { status: 200 })) as typeof fetch
  const parseStart = performance.now()
  JSON.parse(body)
  const parse = performance.now() - parseStart
  let worst = 0, last = performance.now(), beats = 0
  const beat = setInterval(() => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; beats++ }, 2)
  const read = await readBoard(get, 'greenhouse', 'acme')
  clearInterval(beat)
  worst = Math.max(worst, performance.now() - last)
  assert.equal(read?.length, 900)
  assert.match(read![0]!.text ?? '', /- Lead the work/)
  assert.ok(beats >= 5, `anything else got ${beats} turns while the board was read`)
  assert.ok(worst < parse * 2 + 60, `the longest stretch with no turn for anything else was ${worst.toFixed(0)} ms, where parsing the board's JSON alone takes ${parse.toFixed(0)} ms on this machine`)
})
