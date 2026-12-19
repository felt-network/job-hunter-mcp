import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { ResourceUpdatedNotificationSchema } from '@modelcontextprotocol/sdk/types.js'
import { CalendarSync, Vault } from '../src/calendar/sync.ts'
import { hunterServer, TODAY } from '../src/tools.ts'
import { aHunt, ASHBY } from './helpers.ts'

const settle = () => new Promise(r => setTimeout(r, 20))
async function listening() {
  const { hunt, clock } = aHunt(), [a, b] = InMemoryTransport.createLinkedPair(), told: string[] = []
  const server = hunterServer({ hunt, sync: new CalendarSync(hunt, new Vault(mkdtempSync(join(tmpdir(), 'jh-')))), who: 'agent', dashboard: () => null })
  const client = new Client({ name: 'test', version: '1' })
  client.setNotificationHandler(ResourceUpdatedNotificationSchema, (n) => { told.push(n.params.uri) })
  await server.connect(a); await client.connect(b)
  const press = async () => { hunt.ear.soon(0); await settle() }
  hunt.setRules({ agent_replies: 'asks', agent_applies: 'asks' })
  const { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer', url: ASHBY }, 'agent')
  return { hunt, clock, client, told, press, job }
}

test('an agent that subscribed is told once when the person approves, and reads what to send', async () => {
  const { hunt, client, told, press, job } = await listening()
  assert.equal(hunt.ear.listening, false)
  await client.subscribeResource({ uri: TODAY }); await settle()
  assert.equal(hunt.ear.listening, true); assert.deepEqual(told, [])
  hunt.decide(job.id, 'Apply'); await press()
  assert.deepEqual(told, [TODAY])
  assert.match(((await client.readResource({ uri: TODAY })).contents[0] as { text: string }).text, /APPROVED, NOT SENT YET:[\s\S]*Acme/)
  await press()
  assert.equal(told.length, 1)
})
test('an approval taken back before the agent is told wakes nobody', async () => {
  const { hunt, client, told, press, job } = await listening()
  await client.subscribeResource({ uri: TODAY })
  hunt.decide(job.id, 'Apply'); hunt.decide(job.id, null); await press()
  assert.deepEqual(told, [])
})
test('what was approved while no agent was listening is told when one arrives, and not again to the next', async () => {
  const { hunt, client, told, press, job } = await listening()
  hunt.decide(job.id, 'Apply'); await press()
  assert.deepEqual(told, [])
  await client.subscribeResource({ uri: TODAY }); await settle()
  assert.deepEqual(told, [TODAY])
  await client.unsubscribeResource({ uri: TODAY }); assert.equal(hunt.ear.listening, false)
  await client.subscribeResource({ uri: TODAY }); await settle()
  assert.equal(told.length, 1)
})
test('an agent that goes away is no longer counted as listening', async () => {
  const { hunt, client } = await listening()
  await client.subscribeResource({ uri: TODAY }); await client.close(); await settle()
  assert.equal(hunt.ear.listening, false)
})
