import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { CalendarSync, Vault } from '../src/calendar/sync.ts'
import { VERSION } from '../src/tools.ts'
import { askAside, newer, portTaken, publicUrl, webServer } from '../src/web.ts'
import { aHunt, answerWith } from './helpers.ts'
import { boards } from '../src/boards.ts'

const open: ReturnType<typeof webServer>[] = []
after(() => { for (const s of open) { s.close(); s.closeAllConnections() } })
async function door(token: string | null, get?: typeof fetch, public_url?: string) {
  const { hunt } = aHunt(), home = mkdtempSync(join(tmpdir(), 'jh-')), vault = new Vault(home)
  writeFileSync(join(home, 'index.html'), 'page')
  const s = webServer({ hunt, vault, sync: new CalendarSync(hunt, vault), assets: home, port: 1, host: '127.0.0.1', token, ...(get && { get }), ...(public_url && { public_url }) })
  open.push(s)
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r))
  const port = (s.address() as AddressInfo).port
  const ask = (path: string, o: { method?: string, headers?: Record<string, string>, body?: string } = {}) => new Promise<{ status: number, body: string, headers: Record<string, unknown> }>((done, fail) => {
    const r = request({ host: '127.0.0.1', port, path, method: o.method ?? 'GET', headers: { host: `127.0.0.1:${port}`, ...o.headers } }, (res) => { let b = ''; res.on('data', (d: Buffer) => { b += d }); res.on('end', () => done({ status: res.statusCode!, body: b, headers: res.headers })) })
    r.on('error', fail); r.end(o.body)
  })
  return { hunt, ask, port }
}
const json = { 'content-type': 'application/json' }

test('another website can\'t read the hunt or act on it', async () => {
  const { ask, hunt } = await door(null)
  assert.equal((await ask('/api/state')).status, 200)
  assert.equal((await ask('/api/state', { headers: { host: 'evil.example' } })).status, 403)
  for (const origin of ['https://evil.example', 'null']) {
    assert.equal((await ask('/api/do/save_answer', { method: 'POST', headers: { ...json, origin }, body: '{"question":"a","answer":"b","private":false}' })).status, 403)
    assert.equal((await ask('/mcp', { method: 'POST', headers: { ...json, origin }, body: '{}' })).status, 403)
  }
  assert.equal((await ask('/api/do/save_answer', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"question":"a","answer":"b","private":false}' })).status, 415)
  assert.equal(hunt.answers().length, 0)
})
test('files outside the dashboard can\'t be fetched through it', async () => {
  const { ask } = await door(null)
  for (const p of ['/../credentials.json', '/%2e%2e/credentials.json', '/starter.json', '/..%2fcredentials.json']) assert.equal((await ask(p)).status, 404)
})
test('with a token set, nothing is shown without it', async () => {
  const { ask, port } = await door('a-long-secret')
  for (const p of ['/', '/api/state', '/mcp', '/api/export.json']) assert.equal((await ask(p)).status, 401)
  assert.equal((await ask('/api/state', { headers: { authorization: 'Bearer wrong' } })).status, 401)
  assert.equal((await ask('/api/state', { headers: { authorization: 'Bearer a-long-secret' } })).status, 200)
  const r = await ask('/?token=a-long-secret'), cookie = String((r.headers['set-cookie'] as string[])[0])
  assert.match(cookie, /HttpOnly; SameSite=Strict/)
  assert.equal((await ask('/api/state', { headers: { cookie: cookie.split(';')[0]!, host: `anything:${port}` } })).status, 200)
})
test('hosted behind a sign-in, every link it writes is the public one, and only that site can act on it', async () => {
  const at = 'https://jobs.example.com', bearer = { authorization: 'Bearer a-long-secret' }, { ask, hunt } = await door('a-long-secret', undefined, at)
  const setup = JSON.parse((await ask('/api/setup', { headers: bearer })).body) as { url: string, mcp: string, feed: string, google_redirect: string, hosted: string | null }
  assert.deepEqual([setup.url, setup.mcp, setup.google_redirect, setup.hosted], [at, `${at}/mcp`, `${at}/oauth/google`, 'jobs.example.com'])
  assert.equal((JSON.parse((await (await door(null)).ask('/api/setup')).body) as { hosted: string | null }).hosted, null); assert.ok(setup.feed.startsWith(`${at}/feed/`))
  const say = (name: string) => ask('/mcp', { method: 'POST', headers: { ...json, ...bearer, accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } }) })
  hunt.setRules({ titles: ['Cook'] }); const today = (await say('today')).body; assert.match(today, /Dashboard: https:\/\/jobs\.example\.com/); assert.doesNotMatch(today, /127\.0\.0\.1/)
  const save = (origin: string, more: object = bearer) => ask('/api/do/save_answer', { method: 'POST', headers: { ...json, origin, ...more }, body: '{"question":"a","answer":"b","private":false}' })
  assert.deepEqual([(await save(at)).status, (await save(at, {})).status, (await save('https://evil.example')).status, (await save('https://jobs.example.com.evil.example')).status], [200, 401, 403, 403])
})
test('a public address is a whole https site, or it is refused', () => {
  assert.deepEqual([publicUrl(undefined), publicUrl(''), publicUrl('https://jobs.example.com/')], [null, null, 'https://jobs.example.com'])
  for (const bad of ['http://jobs.example.com', 'jobs.example.com', 'https://example.com/jobs', 'https://example.com/?a=1', 'https://me:pw@example.com']) assert.throws(() => publicUrl(bad), /JOB_HUNTER_PUBLIC_URL should be/, bad)
})
test('the bundle names the port, key and address settings that the program reads', () => {
  const named = [...readFileSync('scripts/desktop.mjs', 'utf8').matchAll(/(page_\w+_env): '(\w+)'/g)].map(m => [m[1]!, m[2]!] as const), main = readFileSync('src/main.ts', 'utf8')
  assert.deepEqual(named, [['page_port_env', 'JOB_HUNTER_PORT'], ['page_token_env', 'JOB_HUNTER_TOKEN'], ['page_url_env', 'JOB_HUNTER_PUBLIC_URL']])
  for (const [, name] of named) assert.match(main, new RegExp(`process\\.env\\.${name}\\b`), name)
})
test('the calendar link only opens with its own long key', async () => {
  const { ask, hunt } = await door(null)
  assert.equal((await ask('/feed/guess.ics')).status, 404)
  const { feed } = JSON.parse((await ask('/api/setup')).body) as { feed: string }
  hunt.book({ title: 'Acme', starts: '2026-03-05T11:00', minutes: 30, who: 'agent' })
  assert.match((await ask(new URL(feed).pathname)).body, /SUMMARY:Acme/)
})
test('passwords never come back out through the dashboard', async () => {
  const { ask } = await door(null)
  await ask('/api/do/google_client', { method: 'POST', headers: json, body: JSON.stringify({ client_id: 'x.apps.googleusercontent.com', client_secret: 'very-secret-1' }) })
  for (const p of ['/api/setup', '/api/state', '/api/export.json']) assert.doesNotMatch((await ask(p)).body, /very-secret-1/)
})
test('a posting pasted into the dashboard is kept whole, with its pay read out of it', async () => {
  const { hunt, ask } = await door(null), words = 'Reach truck operator.\nPay: $21.50 - $23.75 per hour, 2nd shift.'
  assert.equal((await ask('/api/do/add_job', { method: 'POST', headers: json, body: JSON.stringify({ company: 'Acme', role: 'Operator', description: words }) })).status, 200)
  const { pay_min, pay_max, pay_per, description } = hunt.job(1)
  assert.deepEqual({ pay_min, pay_max, pay_per, description }, { pay_min: 21.5, pay_max: 23.75, pay_per: 'hour', description: words })
})
test('adding a job by its link follows everything that employer posts', async () => {
  const { hunt, ask } = await door(null, answerWith({ 'boards/acmeair': { jobs: [{ id: 7, title: 'HVAC Technician', absolute_url: 'https://job-boards.greenhouse.io/acmeair/jobs/7', content: '' }] } }))
  const add = async (company: string, url: string) => (await ask('/api/do/add_job', { method: 'POST', headers: json, body: JSON.stringify({ company, role: 'HVAC Technician', url }) })).status
  assert.equal(await add('Acme Air', 'https://job-boards.greenhouse.io/acmeair/jobs/7'), 200)
  assert.deepEqual(boards(hunt).map(b => [b.ats, b.board]), [['greenhouse', 'acmeair']])
  assert.equal(await add('Elsewhere', 'https://elsewhere.example/jobs/9'), 200)
  assert.equal(boards(hunt).length, 1)
})
test('a place that already says remote is not told so twice', async () => {
  const job = (id: string, location: string) => ({ id, title: 'Nurse', location, isRemote: true, jobUrl: `https://jobs.ashbyhq.com/acme/${id}`, descriptionPlain: 'Care.' })
  const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222'
  const { ask } = await door(null, answerWith({ 'job-board/acme': { jobs: [job(a, 'Remote'), job(b, 'Ohio')] } }))
  const place = async (id: string) => (JSON.parse((await ask('/api/do/read_link', { method: 'POST', headers: json, body: JSON.stringify({ url: `https://jobs.ashbyhq.com/acme/${id}` }) })).body) as { place: string }).place
  assert.deepEqual([await place(a), await place(b)], ['Remote', 'Ohio, remote'])
})
test('a dashboard steps aside for a newer copy of the same hunt, and for nothing else', async () => {
  const { hunt } = aHunt(), home = mkdtempSync(join(tmpdir(), 'jh-')), vault = new Vault(home)
  let left = 0
  const s = webServer({ hunt, vault, sync: new CalendarSync(hunt, vault), assets: home, port: 1, host: '127.0.0.1', token: null, home, stepAside: () => { left++ } })
  open.push(s); await new Promise<void>(r => s.listen(0, '127.0.0.1', r))
  const port = (s.address() as AddressInfo).port, ask = (b: object, h = {}) => fetch(`http://127.0.0.1:${port}/api/step-aside`, { method: 'POST', headers: { ...json, ...h }, body: JSON.stringify(b) }).then(r => r.status)
  assert.deepEqual([await ask({ version: '0.0.1', home }), await ask({ version: VERSION, home }), await ask({ version: '99.0.0', home: '/elsewhere' }), await ask({ version: '99.0.0', home }, { origin: 'https://evil.test' }), left], [409, 409, 409, 403, 0])
  assert.equal(await ask({ version: '99.0.0', home }), 200)
  await new Promise(r => setTimeout(r, 30)); assert.equal(left, 1)
  assert.equal(await askAside(port, null, home), 'staying'); assert.equal(await portTaken(port, '127.0.0.1'), true)
  await new Promise<void>((r) => { s.close(() => r()); s.closeAllConnections() }); assert.equal(await portTaken(port, '127.0.0.1'), false)
  assert.deepEqual([newer('0.10.0', '0.9.9'), newer('0.7.0', '0.7.0'), newer('0.7.1', '0.7.0'), newer('1.0.0', '0.9.0'), newer('0.9.0', '1.0.0')], [true, false, true, true, false])
})
test('coming back from Google too late lands on Setup with the reason, not on a blank page of code', async () => {
  const r = await (await door(null)).ask('/oauth/google?state=gone&code=x')
  assert.equal(r.status, 303); assert.match(decodeURIComponent(String(r.headers.location)), /^\/#\/setup\?problem=That sign-in with Google ran out\. Press Google again\.$/)
})

test('once the agent has read an approved reply it can\'t be taken back, and if it never goes it can', async () => {
  const { hunt, ask } = await door(null), now = hunt.now(), act = (what: string, o: object) => ask(`/api/do/${what}`, { method: 'POST', headers: json, body: JSON.stringify(o) })
  let late = 0
  Object.assign(hunt, { now: () => new Date(now.getTime() + late) })
  const { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' })
  hunt.log({ job_id: job.id, kind: 'reply', text: 'Are you free Friday?', person: 'Ann Lee', needs_reply: true, who: 'agent' })
  const { id } = hunt.askReply({ job_id: job.id, draft: 'Yes.' }), sending = async () => (JSON.parse((await ask('/api/state')).body) as { to_send: { has_it: boolean, unsure: boolean }[] }).to_send.map(r => [r.has_it, r.unsure])
  await act('answer_ask', { id, answer: 'Yes.' }); assert.deepEqual(await sending(), [[false, false]])
  assert.equal((await act('reopen_ask', { id })).status, 200); await act('answer_ask', { id, answer: 'Yes.' })
  hunt.ear.wasRead(); assert.deepEqual(await sending(), [[true, false]])
  const refused = await act('reopen_ask', { id })
  assert.equal(refused.status, 400); assert.match(refused.body, /may be on its way/); assert.equal(hunt.repliesToSend().length, 1)
  late = 20 * 60_000; assert.deepEqual(await sending(), [[true, true]]); assert.equal((await act('reopen_ask', { id })).status, 400)
  late = 46 * 60_000; assert.deepEqual(await sending(), [[false, true]]); assert.equal((await act('reopen_ask', { id })).status, 200); assert.equal(hunt.repliesToSend().length, 0)
})
test('an application the agent has started on can\'t be called off as if it hadn\'t', async () => {
  const { hunt, ask } = await door(null), act = (say: string | null, job_id: number) => ask('/api/do/decide', { method: 'POST', headers: json, body: JSON.stringify({ job_id, say }) })
  hunt.setRules({ agent_applies: 'asks' })
  const { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer', url: 'https://jobs.ashbyhq.com/acme/11111111-1111-4111-8111-111111111111' }, 'agent')
  assert.equal((await act('Apply', job.id)).status, 200); assert.equal((await act(null, job.id)).status, 200); await act('Apply', job.id)
  hunt.ear.wasRead()
  for (const say of [null, 'Skip']) { const r = await act(say, job.id); assert.equal(r.status, 400); assert.match(r.body, /already started/) }
  assert.deepEqual((JSON.parse((await ask('/api/state')).body) as { started: number[] }).started, [job.id])
})
