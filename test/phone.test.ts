import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { type NetworkInterfaceInfo, tmpdir } from 'node:os'
import { join } from 'node:path'
import { type AddressInfo, createServer } from 'node:net'
import { test } from 'node:test'
import { letIn, phone, wallIn, ways } from '../src/phone.ts'
import { webServer } from '../src/web.ts'
import { restore, backup } from '../src/backup.ts'
import { CalendarSync, Vault } from '../src/calendar/sync.ts'
import { aHunt } from './helpers.ts'

const net = (address: string, internal = false) => [{ address, family: 'IPv4', internal } as NetworkInterfaceInfo]
const aFreePort = () => new Promise<number>((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => done(port)) }) })

test('the home network comes first, Tailscale after it, and nothing public or made by Docker', () => {
  assert.deepEqual(ways({ lo: net('127.0.0.1', true), docker0: net('172.17.0.1'), ts: net('100.101.5.6'), wan: net('8.8.4.4'), wifi: net('192.168.1.20') }), [{ address: '192.168.1.20', anywhere: false }, { address: '100.101.5.6', anywhere: true }])
})
test('a phone gets in with the key, only to its own part, and turning it off shuts the door', async (t) => {
  const { hunt } = aHunt(), home = mkdtempSync(join(tmpdir(), 'jh-')), vault = new Vault(home), sync = new CalendarSync(hunt, vault), port = await aFreePort(), at = '127.0.0.1'
  const door = phone(port, { get: () => hunt.setting('phone_token'), set: k => hunt.set('phone_token', k) }, (host, token) => webServer({ hunt, sync, vault, assets: home, port, host, token, on_phone: true }), () => [{ address: at, anywhere: false }])
  t.after(() => door.close())
  await door.check(); assert.deepEqual([door.on(), door.links()], [false, []])
  await door.turn(true)
  const url = new URL(door.links()[0]!.url), key = url.searchParams.get('token')!, ask = (path: string, init: RequestInit = {}) => fetch(`http://${at}:${port}${path}`, { ...init, headers: { cookie: `job_hunter=${key}`, 'content-type': 'application/json' } })
  assert.equal((await fetch(`http://${at}:${port}/api/state`)).status, 401)
  assert.equal((await fetch(url, { redirect: 'manual' })).status, 303)
  assert.equal((await ask('/api/state')).status, 200)
  for (const path of ['/mcp', '/api/backup', '/api/export.json', '/oauth/google/start']) assert.equal((await ask(path)).status, 403, path)
  for (const act of ['phone', 'caldav_connect', 'google_client', 'import']) assert.equal((await ask(`/api/do/${act}`, { method: 'POST', body: '{}' })).status, 403, act)
  const setup = await (await ask('/api/setup')).text(); assert.ok(!setup.includes(key)); assert.match(setup, /"on_phone":true,"phone":null/)
  assert.ok(!backup(hunt).includes(key)); restore(hunt, backup(hunt)); assert.equal(hunt.setting('phone_token'), key)
  await door.turn(false); await assert.rejects(ask('/api/state'))
  await door.turn(true); assert.equal((await ask('/api/state')).status, 401)
})
test('Linux inside Windows is told apart from Linux, and from Windows that shares its network', () => {
  const wsl = () => 'Linux version 6.18.58.1-microsoft-standard-WSL2', none = (): string => { throw new Error('not found') }
  assert.equal(wallIn(() => 'Linux version 6.8.0-45-generic (buildd@lcy02)', none), null)
  assert.equal(wallIn(none, none), null)
  assert.equal(wallIn(wsl, () => 'mirrored\n'), 'ask')
  assert.equal(wallIn(wsl, () => 'nat\n'), 'shut')
  assert.equal(wallIn(wsl, none), 'shut')
})
test('the page gets the one Windows step for its own port, and a network that ends at Windows never shows a code that can\'t work', async (t) => {
  const { hunt } = aHunt(), home = mkdtempSync(join(tmpdir(), 'jh-')), vault = new Vault(home), sync = new CalendarSync(hunt, vault), port = await aFreePort(), key = { get: () => hunt.setting('phone_token'), set: (k: string | null) => hunt.set('phone_token', k) }
  const serve = (host: string, token: string) => webServer({ hunt, sync, vault, assets: home, port, host, token, on_phone: true }), find = () => [{ address: '127.0.0.1', anywhere: false }]
  const shut = phone(port, key, serve, find, 'shut'); t.after(() => shut.close())
  await shut.turn(true); assert.deepEqual(shut.links(), []); await shut.turn(false)
  const ask = phone(port, key, serve, find, 'ask'); t.after(() => ask.close())
  await ask.turn(true); assert.equal(ask.links().length, 1)
  assert.deepEqual(ask.wall, { kind: 'ask', command: letIn(port) }); assert.match(letIn(port), new RegExp(`-Direction Inbound -VMCreatorId '\\{40E0AC32-[-0-9A-F]+\\}' -Protocol TCP -LocalPorts ${port}$`))
})
