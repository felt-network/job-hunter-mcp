import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { CalendarSync, Vault } from '../src/calendar/sync.ts'
import type { Hunt } from '../src/hunt.ts'
import { hunterServer } from '../src/tools.ts'

/** One tool, called the way an agent calls it. */
export async function callerOf(hunt: Hunt, name: string, get: typeof fetch = async () => { throw new Error('nothing here goes online') }) {
  const [a, b] = InMemoryTransport.createLinkedPair(), client = new Client({ name: 'test', version: '1' })
  await hunterServer({ hunt, sync: new CalendarSync(hunt, new Vault(mkdtempSync(join(tmpdir(), 'jh-')))), who: 'agent', dashboard: () => null, get }).connect(a); await client.connect(b)
  return async (args: Record<string, unknown>) => ((await client.callTool({ name, arguments: args })).content as { text: string }[])[0]!.text
}
