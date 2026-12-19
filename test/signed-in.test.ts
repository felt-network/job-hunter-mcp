import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeAsk, SIGN_IN_AGAIN } from '../web/signed-in.ts'

const SIGN_IN = 'https://jobs.example.com/login'
/** A stand-in for the door: a sign-in that has run out, and a renewal that answers whatever `renewal` says. */
function door(renewal: number) {
  const s = { in: false, renewals: 0, done: [] as string[] }
  const get = async (path: string, init?: RequestInit): Promise<Response> => {
    if (path === '/api/auth/refresh') {
      s.renewals++; await new Promise(r => setImmediate(r))
      if (renewal === 0) throw new TypeError('Failed to fetch')
      if (renewal === 200 || renewal === 409) s.in = true
      return Response.json({}, { status: renewal })
    }
    if (!s.in) return Response.json({ error: 'Sign in first.', signIn: SIGN_IN }, { status: 401 })
    s.done.push(`${path} ${String(init?.body ?? '')}`.trim())
    return Response.json({ ok: true })
  }
  return { s, ...makeAsk(get) }
}

test('a sign-in that ran out is renewed once for everything waiting on it, and each press is made once', async () => {
  for (const status of [200, 409]) {
    const d = door(status)
    const all = await Promise.all([d.ask('/api/state'), d.ask('/api/do/send', { method: 'POST', body: 'x' }), d.ask('/api/jobs')])
    assert.deepEqual([all.map(r => r.status), d.s.renewals, [...d.s.done].sort(), d.signInAt()], [[200, 200, 200], 1, ['/api/do/send x', '/api/jobs', '/api/state'], null])
  }
})

test('signed out for good: it says so, keeps the page, and says where to sign in until that works', async () => {
  const d = door(401)
  await assert.rejects(d.ask('/api/do/send', { method: 'POST', body: 'x' }), { message: SIGN_IN_AGAIN })
  assert.deepEqual([d.s.done, d.signInAt()], [[], SIGN_IN])
  d.s.in = true
  assert.equal((await d.ask('/api/state')).status, 200)
  assert.equal(d.signInAt(), null)
})

test('a renewal that can\'t be reached is not called signed out, and nothing is pressed', async () => {
  for (const status of [0, 503]) {
    const d = door(status)
    await assert.rejects(d.ask('/api/do/send', { method: 'POST', body: 'x' }), /isn't working right now, so nothing was changed/)
    assert.deepEqual([d.s.done, d.signInAt()], [[], null])
  }
})

test('a copy on your own computer never asks anything to renew', async () => {
  const asked: string[] = [], { ask } = makeAsk(async (path) => { asked.push(path); return Response.json({ error: 'Open the link with the token in it.' }, { status: 401 }) })
  assert.equal((await ask('/api/state')).status, 401)
  assert.deepEqual(asked, ['/api/state'])
})
