import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const p = JSON.parse(readFileSync('package.json', 'utf8'))
rmSync('desktop', { recursive: true, force: true })
mkdirSync('desktop')
cpSync('dist', 'desktop/dist', { recursive: true })
for (const f of ['LICENSE.md', 'NOTICES.md']) copyFileSync(f, `desktop/${f}`)
copyFileSync('docs/icon.png', 'desktop/icon.png')
writeFileSync('desktop/package.json', JSON.stringify({ name: p.name, version: p.version, type: p.type, license: p.license }, null, 2))
writeFileSync('desktop/manifest.json', JSON.stringify({
  manifest_version: '0.3',
  name: p.name,
  display_name: 'Job Hunter',
  version: p.version,
  description: 'Let Claude run your job hunt, and watch it work.',
  long_description: 'Keeps every job, reply, question and interview in one place on this computer, with a dashboard at http://127.0.0.1:4747 while Claude is open. After installing, say: set up my job hunt.',
  author: { name: 'Felt', url: 'https://github.com/felt-network' },
  repository: { type: 'git', url: 'https://github.com/felt-network/job-hunter-mcp' },
  homepage: p.homepage, support: p.bugs, license: p.license, icon: 'icon.png', keywords: ['jobs', 'job search', 'calendar'],
  server: { type: 'node', entry_point: 'dist/cli.js', mcp_config: { command: 'node', args: ['${__dirname}/dist/cli.js'], env: { JOB_HUNTER_HOME: '${user_config.data_folder}' } } },
  user_config: { data_folder: { type: 'directory', title: 'Where your hunt is kept', description: 'The folder for everything it saves. Leave it alone unless you already have one.', required: false, default: '${HOME}/.job-hunter' } },
  tools_generated: true, prompts_generated: true,
  compatibility: { platforms: ['darwin', 'win32', 'linux'], runtimes: { node: p.engines.node } },
  _meta: { 'network.felt.loom': { page_port_env: 'JOB_HUNTER_PORT', page_token_env: 'JOB_HUNTER_TOKEN', page_url_env: 'JOB_HUNTER_PUBLIC_URL' } },
}, null, 2))
