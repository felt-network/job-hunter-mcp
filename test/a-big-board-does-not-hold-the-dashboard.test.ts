import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readBoard } from '../src/boards.ts'

const paragraph = '<p>You will <strong>own</strong> the roadmap &amp; ship with <em>design</em>.</p><ul><li>Lead the work</li><li>Write the evals</li></ul>'
const board = (n: number) => JSON.stringify({ jobs: Array.from({ length: n }, (_, i) => ({ id: i, title: `Engineer ${i}`, absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${i}`, location: { name: 'Remote' }, updated_at: '2026-12-01T00:00:00Z', content: paragraph.repeat(120).replace(/</g, '&lt;').replace(/>/g, '&gt;') })) })

test('reading a big board gives the dashboard turns all through it, not one long freeze at the end', async () => {
  const body = board(900), bytes = new TextEncoder().encode(body), CHUNK = 64 * 1024
  const chunked = (): ReadableStream<Uint8Array> => {
    let at = 0
    return new ReadableStream({ pull(c) { if (at >= bytes.length) { c.close(); return } c.enqueue(bytes.subarray(at, at + CHUNK)); at += CHUNK } })
  }
  const get = (async () => new Response(chunked(), { status: 200 })) as typeof fetch
  const small = board(5)
  await readBoard((async () => new Response(small, { status: 200 })) as typeof fetch, 'greenhouse', 'acme')
  const parseStart = performance.now()
  JSON.parse(body)
  const parse = performance.now() - parseStart
  const start = performance.now()
  let worst = 0, worstAt = 0, last = start, beats = 0
  const gap = (now: number): void => { if (now - last > worst) { worst = now - last; worstAt = last - start } last = now }
  const beat = setInterval(() => { gap(performance.now()); beats++ }, 2)
  const read = await readBoard(get, 'greenhouse', 'acme')
  clearInterval(beat)
  const total = performance.now() - start
  gap(performance.now())
  assert.equal(read?.length, 900)
  assert.match(read![0]!.text ?? '', /- Lead the work/)
  assert.ok(beats >= 5, `anything else got ${beats} turns while the board was read`)
  assert.ok(worst < Math.max(parse * 2 + 60, total / 4), `the longest stretch with no turn for anything else was ${worst.toFixed(0)} ms, starting ${worstAt.toFixed(0)} ms into a ${total.toFixed(0)} ms read, where parsing the board's JSON alone takes ${parse.toFixed(0)} ms on this machine`)
})
