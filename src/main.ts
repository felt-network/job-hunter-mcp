import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { backup, restore } from './backup.ts'
import { keepCopy, openHunt } from './copies.ts'
import { CalendarSync, Vault } from './calendar/sync.ts'
import { homeAt, homeDir } from './db.ts'
import { fillDemo } from './demo.ts'
import { Hunt } from './hunt.ts'
import { exportCsv, exportJson, importText } from './import.ts'
import { sayRead } from './text.ts'
import { hunterServer, todayText, VERSION } from './tools.ts'
import { phone, PHONE_KEY, wallIn, ways } from './phone.ts'
import { askAside, isLoopback, type Neighbour, portTaken, publicUrl, webServer } from './web.ts'

const HELP = `job-hunter-mcp ${VERSION}

  job-hunter-mcp            for your AI agent: speaks MCP on stdin and stdout, and opens the dashboard
  job-hunter-mcp serve      keeps the dashboard running on its own, with MCP at /mcp
  job-hunter-mcp demo       a made-up hunt to look around in. Nothing you do there is kept
  job-hunter-mcp import F   bring in a spreadsheet (CSV), a career-ops applications.md, or an export
  job-hunter-mcp export     your jobs, answers and resume, as JSON. Add --csv for a spreadsheet
  job-hunter-mcp backup F   everything, in one file. Calendar passwords aren't in it
  job-hunter-mcp restore F  puts a backup back, in place of what is here
  job-hunter-mcp today      what the agent would read right now

  --port N     the dashboard's port, and no other
  --from-port N  where to start looking for a free one, 4747 if left out
  --home DIR   where the data lives, ~/.job-hunter if left out
  --host H     answer on another address than this computer. Needs JOB_HUNTER_TOKEN to be set

  Hosting it for someone, behind your own sign-in:
  JOB_HUNTER_PUBLIC_URL  where they open it, like https://jobs.example.com. Every link it writes uses this
  JOB_HUNTER_TOKEN       whatever stands in front sends this as Authorization: Bearer. Never to their browser`

const here = dirname(fileURLToPath(import.meta.url))
const assets = join(here, 'web')

const PORT = 'dashboard_port', STEPS = 60
async function findPort(o: { first: number, saved: number | null, fixed: boolean, host: string, token: string | null, home: string }): Promise<{ port: number, there: Neighbour, pastHunt: boolean }> {
  let pastHunt = false
  const look = async (port: number): Promise<{ port: number, there: Neighbour, free: boolean, pastHunt: boolean }> => {
    const at = port === 0 || !await portTaken(port, o.host) ? { port, there: null, free: true } : { port, there: await askAside(port, o.token, o.home), free: false }
    if (at.there === 'another hunt') pastHunt = true
    return { ...at, pastHunt }
  }
  const ports = o.fixed ? [o.first] : [...new Set([o.saved ?? o.first, ...Array.from({ length: STEPS }, (_, i) => o.first + i).filter(p => p <= 65535)])]
  for (const p of ports) { const at = await look(p); if (at.free || at.there === 'staying' || at.there === 'stepping aside') return at }
  return await look(o.first)
}
const savedPort = (v: string | null): number | null => { const m = /^(\d+):hunt$/.exec(v ?? ''); return m ? Number(m[1]) : null }

export async function main(argv: string[]): Promise<void> {
  const { values: v, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { port: { type: 'string' }, home: { type: 'string' }, host: { type: 'string' }, 'from-port': { type: 'string' }, csv: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } })
  const command = positionals[0] ?? 'mcp'
  if (v.help || command === 'help') { console.log(HELP); return }
  if (v.version) { console.log(VERSION); return }
  const demo = command === 'demo'
  const home = demo ? mkdtempSync(join(tmpdir(), 'job-hunter-demo-')) : resolve(homeAt(v.home ?? homeDir()))
  const chosen = v.port ?? process.env.JOB_HUNTER_PORT, first = Number(chosen ?? v['from-port'] ?? (demo ? 4748 : 4747)), host = v.host ?? process.env.JOB_HUNTER_HOST ?? '127.0.0.1', token = process.env.JOB_HUNTER_TOKEN || null, public_url = publicUrl(process.env.JOB_HUNTER_PUBLIC_URL)
  if (!Number.isInteger(first) || first < 0 || first > 65535) throw new Error(`${chosen ?? v['from-port']} is not a port.`)
  if (!isLoopback(host) && token === null) throw new Error('Answering on another address would let anyone who can reach it read your job hunt. Set JOB_HUNTER_TOKEN to a long random string first.')
  if (public_url !== null && token === null) throw new Error('JOB_HUNTER_PUBLIC_URL says people reach this from elsewhere, so it needs JOB_HUNTER_TOKEN too: a long random string that whatever stands in front sends as Authorization: Bearer.')
  const hunt = new Hunt(openHunt(home)), vault = new Vault(home), sync = new CalendarSync(hunt, vault)
  if (demo) fillDemo(hunt)
  else hunt.set('home', home)

  if (command === 'import') {
    if (!positionals[1]) throw new Error('Which file? job-hunter-mcp import applications.csv')
    const r = importText(hunt, readFileSync(positionals[1], 'utf8'))
    console.log(`${r.made} ${r.made === 1 ? 'job' : 'jobs'} brought in.${r.already ? ` ${r.already} were already here.` : ''}${r.answers ? ` ${r.answers} answers saved.` : ''}${sayRead(r).map(l => `\n${l}`).join('')}`)
    return
  }
  if (command === 'export') { process.stdout.write(v.csv ? exportCsv(hunt) : `${JSON.stringify(exportJson(hunt), null, 2)}\n`); return }
  if (command === 'backup' || command === 'restore') {
    const file = positionals[1]
    if (!file) throw new Error(`Which file? job-hunter-mcp ${command} job-hunt.db`)
    if (command === 'backup') {
      if (existsSync(file)) throw new Error(`${file} is already there. Pick another name.`)
      writeFileSync(file, backup(hunt), { mode: 0o600 }); console.log(`Everything is in ${file}. Calendar passwords aren't, so on a new computer you connect your calendar again.`)
    }
    else {
      const bytes = readFileSync(file), was = keepCopy(hunt, home), r = restore(hunt, bytes)
      console.log(`${r.jobs.toLocaleString()} ${r.jobs === 1 ? 'job' : 'jobs'} put back.${was ? ` What was here is in ${was}.` : ''}`)
    }
    return
  }
  if (command === 'today') { console.log(todayText({ hunt, sync, who: 'agent', dashboard: () => null })); return }
  if (!['mcp', 'serve', 'demo'].includes(command)) throw new Error(`There is no "${command}" command.\n\n${HELP}`)

  const fixed = chosen !== undefined || first === 0
  const pick = () => findPort({ first, saved: savedPort(hunt.setting(PORT)), fixed, host, token, home })
  let { port, there, pastHunt } = await pick()

  type Web = { url: string, close: () => void }
  let running: Web | null = null, quietUntil = 0
  const start = async (): Promise<Web | null> => {
    if (port !== 0 && await portTaken(port, host)) return null
    const stepAside = () => { quietUntil = Date.now() + 5000; running?.close(); running = null; openTo?.close() }
    const s = webServer({ hunt, sync, vault, assets, port, host, token, public_url, demo, home, stepAside, ...(openTo ? { phone: openTo } : {}) })
    return new Promise((done, fail) => {
      s.once('error', (e: NodeJS.ErrnoException) => { s.close(); if (e.code === 'EADDRINUSE') done(null); else fail(e) })
      s.listen(port, host, () => { done({ url: `http://${isLoopback(host) ? '127.0.0.1' : host}:${port}`, close: () => { s.close(); s.closeAllConnections() } }) })
    })
  }
  const phoneOn = () => (demo || public_url !== null || !isLoopback(host) || port === 0 ? undefined : phone(port, { get: () => hunt.setting(PHONE_KEY), set: k => hunt.set(PHONE_KEY, k) }, (at, key) => webServer({ hunt, sync, vault, assets, port, host: at, token: key, home, on_phone: true }), ways, wallIn()))
  let openTo = phoneOn()
  running = await start()
  const sameHunt = async () => (running || there === 'another hunt' ? null : await askAside(port, token, home).then(o => (o === 'another hunt' ? null : o)))
  let other = await sameHunt()
  for (let i = 0; !fixed && !running && other === null && i < STEPS; i++) { ({ port, there, pastHunt } = await pick()); openTo = phoneOn(); running = await start(); other = await sameHunt() }
  if (chosen === undefined && (running || other !== null)) hunt.set(PORT, port !== first && pastHunt ? `${port}:hunt` : null)
  for (let i = 0; other === 'stepping aside' && !running && i < 60; i++) { await new Promise(r => setTimeout(r, 50)); running = await start() }
  if (running) await openTo?.check()
  let trying = false
  const keep = setInterval(() => { void (async () => { if (running) { await openTo?.check(); return } if (trying || Date.now() < quietUntil) return; trying = true; try { running = await start() } finally { trying = false } })() }, 1500)
  if (command !== 'mcp') {
    const web = running as Web | null
    if (!web) { clearInterval(keep); throw new Error(other === null ? `Port ${port} is taken by another program. Pick another with --port.` : `The dashboard is already running at http://127.0.0.1:${port}`) }
    console.log(demo ? `A made-up hunt is at ${web.url}\nPress Ctrl C to end it.` : `Dashboard: ${web.url}${token ? '/?token=(your JOB_HUNTER_TOKEN)' : ''}\nMCP: ${web.url}/mcp`)
    return
  }
  if (!running && other === null) console.error(`job-hunter-mcp: port ${port} is taken by another program, so there is no dashboard. Set JOB_HUNTER_PORT to another one, or leave it out.`)
  const server = hunterServer({ hunt, sync, who: 'agent', dashboard: () => (running || other !== null ? public_url ?? `http://127.0.0.1:${port}` : null) })
  const stop = () => { clearInterval(keep); running?.close(); openTo?.close(); process.exit(0) }
  process.stdin.on('end', stop); process.stdin.on('close', stop)
  process.on('SIGTERM', stop); process.on('SIGINT', stop)
  await server.connect(new StdioServerTransport())
}
