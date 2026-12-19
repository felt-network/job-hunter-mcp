import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://local').pathname.replace(/^\/job-hunter-mcp\//, '/'), at = join('dist-site', path.endsWith('/') ? `${path}index.html` : path)
  if (!existsSync(at)) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(at)] ?? 'application/octet-stream' }).end(readFileSync(at))
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const chrome = spawn(process.env.CHROME ?? 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--virtual-time-budget=15000', '--dump-dom', `http://127.0.0.1:${server.address().port}/job-hunter-mcp/try/`])
let page = ''
chrome.stdout.on('data', (d) => { page += d })
await new Promise(r => chrome.on('close', r))
server.close()
const want = ['Maya', 'pretend agent', 'Ternwick'], missing = want.filter(w => !page.includes(w))
if (missing.length) { console.error(`The page opened without ${missing.join(', ')}.\n${page.slice(0, 2000)}`); process.exit(1) }
console.log('The made-up hunt opens in Chrome.')
