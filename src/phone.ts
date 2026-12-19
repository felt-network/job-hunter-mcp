import { randomBytes } from 'node:crypto'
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

export type Phone = { on: () => boolean, links: () => { url: string, anywhere: boolean }[], turn: (on: boolean) => Promise<void>, check: () => Promise<void>, close: () => void }
export type Key = { get: () => string | null, set: (key: string | null) => void }
export function phone(port: number, key: Key, serve: (host: string, token: string) => Server, find: () => Way[] = ways): Phone {
  const doors = new Map<string, { server: Server, token: string, way: Way }>()
  const shut = (at: string) => { const d = doors.get(at); doors.delete(at); d?.server.close(); d?.server.closeAllConnections() }
  const open = (way: Way, token: string) => new Promise<void>((done) => {
    const server = serve(way.address, token)
    server.once('error', () => { server.close(); done() })
    server.listen(port, way.address, () => { doors.set(way.address, { server, token, way }); done() })
  })
  let last = Promise.resolve()
  const check = () => (last = last.then(async () => {
    const token = key.get(), want = token ? find() : []
    for (const [at, d] of doors) if (d.token !== token || !want.some(w => w.address === at)) shut(at)
    for (const w of want) if (!doors.has(w.address)) await open(w, token!)
  }))
  return {
    on: () => key.get() !== null, check, close: () => { for (const at of [...doors.keys()]) shut(at) },
    links: () => [...doors.values()].sort((a, b) => Number(a.way.anywhere) - Number(b.way.anywhere)).map(d => ({ url: `http://${d.way.address}:${port}/?token=${d.token}`, anywhere: d.way.anywhere })),
    turn: async (on) => { key.set(on ? randomBytes(24).toString('base64url') : null); await check() },
  }
}
