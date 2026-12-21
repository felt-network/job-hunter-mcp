import assert from 'node:assert/strict'
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../dist/cli.js', import.meta.url)), running: ChildProcess[] = []
after(() => { for (const p of running) p.kill() })

const freePort = (): Promise<number> => new Promise((done) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => done(port)) }) })

async function copy(folder: string, base: number) {
  const p = spawn(process.execPath, [CLI, '--home', folder, '--from-port', String(base)], { stdio: ['pipe', 'pipe', 'pipe'] }), waiting = new Map<number, (text: string) => void>()
  running.push(p)
  let left = '', id = 0
  p.stdout.on('data', (d: Buffer) => { const lines = (left + d).split('\n'); left = lines.pop()!; for (const l of lines) { const m = JSON.parse(l) as { id: number, result?: { content?: { text: string }[] } }; waiting.get(m.id)?.(m.result?.content?.[0]?.text ?? '') } })
  let heard = ''
  p.stderr.on('data', (d: Buffer) => { heard += d })
  const within = <T>(what: string, start: (done: (v: T) => void) => void) => new Promise<T>((done, fail) => {
    const gone = (code: number | null, signal: string | null) => fail(new Error(`${what}: it quit with ${code ?? signal}. ${heard}`)), late = setTimeout(() => fail(new Error(`${what}: nothing for 30 seconds. It is ${p.exitCode === null ? 'still running' : 'gone'}. ${heard}`)), 30_000)
    if (what !== 'quit') p.once('exit', gone)
    start((v) => { clearTimeout(late); p.off('exit', gone); done(v) })
  })
  const ask = (method: string, params: object) => within<string>(`${method} ${JSON.stringify(params).slice(0, 80)}`, (done) => { waiting.set(++id, done); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`) })
  await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  const tool = (name: string, args: object = {}) => ask('tools/call', { name, arguments: args })
  const page = async () => /Dashboard: (http:\/\/127\.0\.0\.1:\d+)/.exec(await tool('today'))?.[1] ?? null
  return { tool, page, stop: () => within<void>('quit', (done) => { p.once('exit', () => done()); p.stdin.end() }) }
}
const names = async (page: string): Promise<string[]> => ((await (await fetch(`${page}/api/answers`, { signal: AbortSignal.timeout(30_000) })).json()) as { answers: { answer: string }[] }).answers.map(a => a.answer)

test('two people\'s hunts on one computer each get their own page, and keep its address', async () => {
  const base = await freePort(), folders = [0, 1].map(() => mkdtempSync(join(tmpdir(), 'jh-two-')))
  const [ana, ben] = [await copy(folders[0]!, base), await copy(folders[1]!, base)]
  await ana.tool('answers', { op: 'save', question: 'Full name', answer: 'Ana', from: 'person' }); await ben.tool('answers', { op: 'save', question: 'Full name', answer: 'Ben', from: 'person' })
  const [hers, his] = [await ana.page(), await ben.page()]
  assert.equal(hers, `http://127.0.0.1:${base}`); assert.notEqual(his, null); assert.notEqual(his, hers)
  assert.deepEqual([await names(hers!), await names(his!)], [['Ana'], ['Ben']])

  await ana.stop(); await ben.stop()
  const benFirst = await copy(folders[1]!, base), anaSecond = await copy(folders[0]!, base)
  assert.deepEqual([await benFirst.page(), await anaSecond.page()], [his, hers])
  assert.deepEqual([await names(hers!), await names(his!)], [['Ana'], ['Ben']])
})

test('a second agent on the same hunt is sent to the page that is already open', async () => {
  const base = await freePort(), folder = mkdtempSync(join(tmpdir(), 'jh-one-'))
  const [first, second] = [await copy(folder, base), await copy(folder, base)]
  assert.deepEqual([await first.page(), await second.page()], [`http://127.0.0.1:${base}`, `http://127.0.0.1:${base}`])
})

test('a port another program has is stepped past', async () => {
  const taken = createServer(s => s.destroy()); await new Promise<void>((r) => { taken.listen(0, '127.0.0.1', () => r()) })
  const base = (taken.address() as { port: number }).port, only = await copy(mkdtempSync(join(tmpdir(), 'jh-past-')), base), page = await only.page()
  assert.notEqual(page, null); assert.notEqual(page, `http://127.0.0.1:${base}`)
  await new Promise<void>((r) => { taken.close(() => r()) })
})

test('a page that stepped past a silent program comes back to its own port once that port is free', async () => {
  const taken = createServer(s => s.destroy()); await new Promise<void>((r) => { taken.listen(0, '127.0.0.1', () => r()) })
  const base = (taken.address() as { port: number }).port, folder = mkdtempSync(join(tmpdir(), 'jh-home-')), first = await copy(folder, base), away = await first.page()
  assert.notEqual(away, `http://127.0.0.1:${base}`)
  await first.stop(); await new Promise<void>((r) => { taken.close(() => r()) })
  const again = await copy(folder, base)
  assert.equal(await again.page(), `http://127.0.0.1:${base}`)
  await again.stop()
})

test('hunts that start at the same moment each get a page', async () => {
  const base = await freePort(), all = await Promise.all(Array.from({ length: 6 }, () => copy(mkdtempSync(join(tmpdir(), 'jh-race-')), base)))
  await Promise.all(all.map((c, i) => c.tool('answers', { op: 'save', question: 'Full name', answer: `Person ${i}`, from: 'person' })))
  const pages = await Promise.all(all.map(c => c.page()))
  assert.equal(pages.includes(null), false); assert.equal(new Set(pages).size, all.length)
  assert.deepEqual(await Promise.all(pages.map(p => names(p!))), all.map((_, i) => [`Person ${i}`]))
})

test('a connection that dies without a word doesn\'t end the program', async () => {
  const p = spawn(process.execPath, [fileURLToPath(new URL('alone.ts', import.meta.url))], { stdio: ['ignore', 'pipe', 'ignore'] })
  let said = ''
  p.stdout.on('data', (d: Buffer) => { said += d })
  await new Promise((r) => { p.once('close', r) })
  assert.match(said, /answered null/)
})
