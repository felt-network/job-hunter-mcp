import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { CalendarSync, Vault } from './calendar/sync.ts'
import { homeDir, openDb } from './db.ts'
import { fillDemo } from './demo.ts'
import { Hunt } from './hunt.ts'
import { exportCsv, exportJson, importText } from './import.ts'
import { sayRead } from './text.ts'
import { hunterServer, todayText, VERSION } from './tools.ts'
import { askAside, isLoopback, portTaken, webServer } from './web.ts'

const HELP = `job-hunter-mcp ${VERSION}

  job-hunter-mcp            for your AI agent: speaks MCP on stdin and stdout, and opens the dashboard
  job-hunter-mcp serve      keeps the dashboard running on its own, with MCP at /mcp
  job-hunter-mcp demo       a made-up hunt to look around in. Nothing you do there is kept
  job-hunter-mcp import F   bring in a spreadsheet (CSV), a career-ops applications.md, or an export
  job-hunter-mcp export     everything, as JSON. Add --csv for a spreadsheet
  job-hunter-mcp today      what the agent would read right now

  --port N     the dashboard's port, 4747 if left out
  --home DIR   where the data lives, ~/.job-hunter if left out
  --host H     answer on another address than this computer. Needs JOB_HUNTER_TOKEN to be set`

const here = dirname(fileURLToPath(import.meta.url))
const assets = join(here, 'web'), starter = join(here, '..', 'data', 'starter-boards.json')

export async function main(argv: string[]): Promise<void> {
  const { values: v, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { port: { type: 'string' }, home: { type: 'string' }, host: { type: 'string' }, csv: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } })
  const command = positionals[0] ?? 'mcp'
  if (v.help || command === 'help') { console.log(HELP); return }
  if (v.version) { console.log(VERSION); return }
  const demo = command === 'demo'
  const home = demo ? mkdtempSync(join(tmpdir(), 'job-hunter-demo-')) : resolve(v.home ?? homeDir())
  const port = Number(v.port ?? process.env.JOB_HUNTER_PORT ?? (demo ? 4748 : 4747)), host = v.host ?? process.env.JOB_HUNTER_HOST ?? '127.0.0.1', token = process.env.JOB_HUNTER_TOKEN || null
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`${v.port ?? process.env.JOB_HUNTER_PORT} is not a port.`)
  if (!isLoopback(host) && token === null) throw new Error('Answering on another address would let anyone who can reach it read your job hunt. Set JOB_HUNTER_TOKEN to a long random string first.')
  const hunt = new Hunt(openDb(join(home, 'hunt.db'))), vault = new Vault(home), sync = new CalendarSync(hunt, vault)
  if (demo) fillDemo(hunt)
  else hunt.set('home', home)

  if (command === 'import') {
    if (!positionals[1]) throw new Error('Which file? job-hunter-mcp import applications.csv')
    const r = importText(hunt, readFileSync(positionals[1], 'utf8'))
    console.log(`${r.made} ${r.made === 1 ? 'job' : 'jobs'} brought in.${r.already ? ` ${r.already} were already here.` : ''}${r.answers ? ` ${r.answers} answers saved.` : ''}${sayRead(r).map(l => `\n${l}`).join('')}`)
    return
  }
  if (command === 'export') { process.stdout.write(v.csv ? exportCsv(hunt) : `${JSON.stringify(exportJson(hunt), null, 2)}\n`); return }
  if (command === 'today') { console.log(todayText({ hunt, sync, who: 'agent', dashboard: () => null })); return }
  if (!['mcp', 'serve', 'demo'].includes(command)) throw new Error(`There is no "${command}" command.\n\n${HELP}`)

  type Web = { url: string, close: () => void }
  let running: Web | null = null, quietUntil = 0
  const start = async (): Promise<Web | null> => {
    if (port !== 0 && await portTaken(port, host)) return null
    const stepAside = () => { quietUntil = Date.now() + 5000; running?.close(); running = null }
    const s = webServer({ hunt, sync, vault, assets, starter, port, host, token, demo, home, stepAside })
    return new Promise((done, fail) => {
      s.once('error', (e: NodeJS.ErrnoException) => { s.close(); if (e.code === 'EADDRINUSE') done(null); else fail(e) })
      s.listen(port, host, () => { done({ url: `http://${isLoopback(host) ? '127.0.0.1' : host}:${port}`, close: () => { s.close(); s.closeAllConnections() } }) })
    })
  }
  running = await start()
  const other = running ? null : await askAside(port, token, home)
  for (let i = 0; other === 'stepping aside' && !running && i < 60; i++) { await new Promise(r => setTimeout(r, 50)); running = await start() }
  let trying = false
  const keep = setInterval(() => { void (async () => { if (running || trying || Date.now() < quietUntil) return; trying = true; try { running = await start() } finally { trying = false } })() }, 1500)
  if (command !== 'mcp') {
    const web = running as Web | null
    if (!web) { clearInterval(keep); throw new Error(other === null ? `Port ${port} is taken by another program. Pick another with --port.` : `The dashboard is already running at http://127.0.0.1:${port}`) }
    console.log(demo ? `A made-up hunt is at ${web.url}\nPress Ctrl C to end it.` : `Dashboard: ${web.url}${token ? '/?token=(your JOB_HUNTER_TOKEN)' : ''}\nMCP: ${web.url}/mcp`)
    return
  }
  if (!running && other === null) console.error(`job-hunter-mcp: port ${port} is taken by another program, so there is no dashboard. Set JOB_HUNTER_PORT to another one.`)
  const server = hunterServer({ hunt, sync, who: 'agent', dashboard: () => (running || other !== null ? `http://127.0.0.1:${port}` : null) })
  const stop = () => { clearInterval(keep); running?.close(); process.exit(0) }
  process.stdin.on('end', stop); process.stdin.on('close', stop)
  process.on('SIGTERM', stop); process.on('SIGINT', stop)
  await server.connect(new StdioServerTransport())
}
