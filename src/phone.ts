import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { type NetworkInterfaceInfo, networkInterfaces } from 'node:os'

const NOT_A_NETWORK = /^(docker|br-|veth|virbr|vmnet|vboxnet|vEthernet)/i
const HOME = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./], TAILSCALE = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./

export const PHONE_KEY = 'phone_token'
export type Way = { address: string, anywhere: boolean }
export function ways(nets: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): Way[] {
  const mine = Object.entries(nets).filter(([name]) => !NOT_A_NETWORK.test(name)).flatMap(([, list]) => list ?? []).filter(n => n.family === 'IPv4' && !n.internal).map(n => n.address)
  const rank = (a: string) => (TAILSCALE.test(a) ? HOME.length : HOME.findIndex(h => h.test(a)))
  return [...new Set(mine)].filter(a => rank(a) >= 0).sort((a, b) => rank(a) - rank(b)).map(address => ({ address, anywhere: TAILSCALE.test(address) }))
}

/** Linux inside Windows. 'ask': Windows turns phones away until it's told to let them in, once. 'shut': the home network ends at Windows. */
export type Wall = 'ask' | 'shut'
const run = (): string => execFileSync('wslinfo', ['--networking-mode'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
export function wallIn(version: () => string = () => readFileSync('/proc/version', 'utf8'), mode: () => string = run): Wall | null {
  try { if (!/microsoft/i.test(version())) return null }
  catch { return null }
  try { return /mirrored/.test(mode()) ? 'ask' : 'shut' }
  catch { return 'shut' }
}
const WSL = '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}'
export const letIn = (port: number): string => `New-NetFirewallHyperVRule -Name "JobHunter${port}" -DisplayName "Job Hunter, for my phone" -Direction Inbound -VMCreatorId '${WSL}' -Protocol TCP -LocalPorts ${port}`

export type Phone = { on: () => boolean, links: () => { url: string, anywhere: boolean }[], wall: { kind: Wall, command: string | null } | null, turn: (on: boolean) => Promise<void>, check: () => Promise<void>, close: () => void }
export type Key = { get: () => string | null, set: (key: string | null) => void }
export function phone(port: number, key: Key, serve: (host: string, token: string) => Server, find: () => Way[] = ways, wall: Wall | null = null): Phone {
  const doors = new Map<string, { server: Server, token: string, way: Way }>()
  const shut = (at: string) => { const d = doors.get(at); doors.delete(at); d?.server.close(); d?.server.closeAllConnections() }
  const open = (way: Way, token: string) => new Promise<void>((done) => {
    const server = serve(way.address, token)
    server.once('error', () => { server.close(); done() })
    server.listen(port, way.address, () => { doors.set(way.address, { server, token, way }); done() })
  })
  let last = Promise.resolve()
  const check = () => (last = last.then(async () => {
    const token = key.get(), want = token ? find().filter(w => wall !== 'shut' || w.anywhere) : []
    for (const [at, d] of doors) if (d.token !== token || !want.some(w => w.address === at)) shut(at)
    for (const w of want) if (!doors.has(w.address)) await open(w, token!)
  }))
  return {
    wall: wall && { kind: wall, command: wall === 'ask' ? letIn(port) : null }, on: () => key.get() !== null, check, close: () => { for (const at of [...doors.keys()]) shut(at) },
    links: () => [...doors.values()].sort((a, b) => Number(a.way.anywhere) - Number(b.way.anywhere)).map(d => ({ url: `http://${d.way.address}:${port}/?token=${d.token}`, anywhere: d.way.anywhere })),
    turn: async (on) => { key.set(on ? randomBytes(24).toString('base64url') : null); await check() },
  }
}
