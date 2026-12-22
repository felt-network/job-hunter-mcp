import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { CalendarSync, Vault } from '../src/calendar/sync.ts'
import { localDate, localTime } from '../src/time.ts'
import { hunterServer } from '../src/tools.ts'
import { aHunt, ZONE } from './helpers.ts'

async function anAgent() {
  const { hunt, clock } = aHunt(), [a, b] = InMemoryTransport.createLinkedPair()
  await hunterServer({ hunt, sync: new CalendarSync(hunt, new Vault(mkdtempSync(join(tmpdir(), 'jh-')))), who: 'agent', dashboard: () => null, get: (async () => new Response('{}', { status: 404 })) as typeof fetch }).connect(a)
  const client = new Client({ name: 'test', version: '1' }); await client.connect(b)
  return { hunt, clock, say: async (name: string, args: Record<string, unknown> = {}) => { const r = await client.callTool({ name, arguments: args }); return { text: (r.content as { text: string }[])[0]!.text, refused: r.isError === true } } }
}

test('one press on a missed call holds three times on three days inside their hours, never today, and leaves an approved note for the agent to send', async () => {
  const { hunt, say } = await anAgent(), job = hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent').job.id
  const missed = hunt.book({ title: 'Acme, intro call', starts: '2026-03-03T13:30', minutes: 30, who: 'agent', job_id: job, with_whom: 'Komal Kalia (talent)' })
  const r = hunt.reschedule(missed.id, 'you')
  assert.equal(r.holds.length, 3)
  const days = r.holds.map(h => localDate(new Date(h.starts), ZONE))
  assert.equal(new Set(days).size, 3)
  assert.ok(days.every(d => d > '2026-03-04'), days.join(' '))
  assert.ok(r.holds.every(h => localTime(new Date(h.starts), ZONE) >= '10:00' && Date.parse(h.ends) - Date.parse(h.starts) === 30 * 60_000))
  assert.equal(hunt.meeting(missed.id).state, 'missed')
  const reply = hunt.repliesToSend().find(x => x.job.id === job)!
  assert.equal(reply.to_whom, 'Komal Kalia (talent)')
  assert.match(reply.answer!, /^Hi Komal, I'm sorry I missed our call on Tue, Mar 3\. Could we try again\?/)
  assert.ok(r.holds.every(h => reply.answer!.includes(r.say(h.starts))), reply.answer!)
  assert.doesNotMatch(reply.answer!, /—/)
  assert.match((await say('today')).text, /THE PERSON APPROVED THESE REPLIES[^]*#\d+ Acme, to Komal Kalia \(talent\): "Hi Komal, I'm sorry I missed/)
})

test('a call still ahead is cancelled and asked to move, and an agent can only do it with the person\'s own words', async () => {
  const { hunt, say } = await anAgent(), job = hunt.saveJob({ company: 'Bolt', role: 'Engineer' }, 'agent').job.id
  const ahead = hunt.book({ title: 'Bolt, technical interview', starts: '2026-03-05T15:30', minutes: 45, who: 'agent', job_id: job, with_whom: 'Luke' })
  const refused = await say('book', { id: ahead.id, reschedule: true })
  assert.equal(refused.refused, true)
  assert.match(refused.text, /only when the person asks/)
  assert.equal(hunt.meeting(ahead.id).state, 'booked')
  const moved = await say('book', { id: ahead.id, reschedule: true, said: 'can you move Bolt, something came up' })
  assert.equal(moved.refused, false, moved.text)
  assert.equal(hunt.meeting(ahead.id).state, 'cancelled')
  const reply = hunt.repliesToSend().find(x => x.job.id === job)!
  assert.match(reply.answer!, /^Hi Luke, could we move our call on Thu, Mar 5, 3:30 PM MST\? I'm free /)
  assert.ok(hunt.holds().filter(h => h.person === 'Luke').every(h => Date.parse(h.ends) - Date.parse(h.starts) === 45 * 60_000))
  assert.ok(hunt.holds().filter(h => h.person === 'Luke').every(h => localDate(new Date(h.starts), ZONE) !== '2026-03-05'), 'never the day of the call being moved')
})

test('a reschedule with no free time inside their hours says so and changes nothing', async () => {
  const { hunt } = await anAgent(), job = hunt.saveJob({ company: 'Cove', role: 'Engineer' }, 'agent').job.id
  const m = hunt.book({ title: 'Cove, call', starts: '2026-03-03T13:30', minutes: 30, who: 'agent', job_id: job, with_whom: 'Ana' })
  hunt.setRules({ days_off: Array.from({ length: 30 }, (_, i) => localDate(new Date(Date.parse('2026-03-04T12:00:00Z') + i * 86_400_000), ZONE)) })
  assert.throws(() => hunt.reschedule(m.id, 'you'), /No free time in your interview hours/)
  assert.equal(hunt.meeting(m.id).state, 'booked')
  assert.equal(hunt.repliesToSend().length, 0)
})
