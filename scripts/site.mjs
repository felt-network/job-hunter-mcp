import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const out = 'dist-site/try', { version } = JSON.parse(readFileSync('package.json', 'utf8'))
rmSync('dist-site', { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const inBrowser = { name: 'in-browser', setup(b) {
  b.onResolve({ filter: /^node:/ }, a => ({ path: resolve('site/node', `${a.path.slice(5)}.js`) }))
  b.onResolve({ filter: /^@modelcontextprotocol\/sdk/ }, () => ({ path: 'sdk', namespace: 'none' }))
  b.onResolve({ filter: /\/tools\.ts$/ }, () => ({ path: 'tools', namespace: 'none' }))
  b.onLoad({ filter: /.*/, namespace: 'none' }, a => ({ contents: a.path === 'tools' ? `export const VERSION = ${JSON.stringify(version)}; export const hunterServer = null` : 'const none = null; export { none as StreamableHTTPServerTransport, none as StreamableHTTPClientTransport, none as Client }' }))
} }
const HOME = 'https://felt-network.github.io/job-hunter-mcp', ABOUT = 'See how an AI finds jobs, writes the replies and gets you ready for interviews. You decide what gets sent. Nothing to install, and nothing is really sent.'
const CARD = `<meta name="description" content="${ABOUT}">
<meta property="og:title" content="Try Job Hunter with a pretend job search"><meta property="og:description" content="${ABOUT}"><meta property="og:image" content="${HOME}/preview.png"><meta property="og:url" content="${HOME}/try/"><meta name="twitter:card" content="summary_large_image">
<meta name="get-it" content="../#yours">`
const shared = { bundle: true, logLevel: 'warning', legalComments: 'eof', platform: 'browser', target: 'es2022', format: 'esm', minify: true }
await build({ ...shared, entryPoints: { try: 'site/try.js' }, outdir: out, splitting: true, jsx: 'automatic', jsxImportSource: 'preact', plugins: [inBrowser], define: { 'process.env.JOB_HUNTER_HOME': 'undefined', global: 'globalThis' } })
await build({ ...shared, entryPoints: { app: 'web/app.css' }, outdir: out, loader: { '.woff2': 'copy' }, assetNames: '[name]' })
copyFileSync('node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm', `${out}/sqlite3.wasm`)
copyFileSync('web/icon.svg', `${out}/icon.svg`)
writeFileSync(`${out}/index.html`, readFileSync('web/index.html', 'utf8')
  .replace(/<link rel="manifest"[^>]*>\n/, '')
  .replace('href="/icon.svg"', 'href="icon.svg"').replace('href="/app.css"', 'href="app.css"').replace('src="/app.js"', 'src="try.js"')
  .replace('<title>Job hunt</title>', `<title>Try Job Hunter with a pretend job search</title>\n${CARD}`))
copyFileSync('site/front/preview.png', 'dist-site/preview.png')
copyFileSync('node_modules/@fontsource-variable/overpass/files/overpass-latin-wght-normal.woff2', 'dist-site/overpass.woff2')
copyFileSync('web/icon.svg', 'dist-site/icon.svg')
const front = readFileSync('site/front/index.html', 'utf8')
if (!front.includes('id="yours"')) throw new Error('The front page needs id="yours": the made-up hunt sends people there.')
writeFileSync('dist-site/index.html', front.replace('</title>', `</title>\n<link rel="icon" href="icon.svg" type="image/svg+xml">\n<meta property="og:title" content="Job Hunter: get help with the hard parts of finding work"><meta property="og:description" content="An AI finds jobs that fit you, writes the replies and helps you get ready for interviews. You decide what gets sent."><meta property="og:image" content="${HOME}/preview.png"><meta property="og:url" content="${HOME}/"><meta name="twitter:card" content="summary_large_image">`))
