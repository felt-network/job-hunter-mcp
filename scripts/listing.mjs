import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const file = process.argv[2], { version } = JSON.parse(readFileSync('package.json', 'utf8')), repo = 'https://github.com/felt-network/job-hunter-mcp'
if (!file) throw new Error('Which file? bun scripts/listing.mjs job-hunter.mcpb')
const description = 'Runs a job hunt with you: finds jobs that fit, keeps the records, books interviews, asks first.'
if (description.length > 100) throw new Error(`The registry takes 100 letters of description, and this is ${description.length}.`)
writeFileSync('server.json', `${JSON.stringify({
  $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
  name: 'io.github.felt-network/job-hunter-mcp',
  title: 'Job Hunter',
  description,
  version,
  websiteUrl: 'https://felt-network.github.io/job-hunter-mcp/try/',
  repository: { url: repo, source: 'github' },
  icons: [{ src: 'https://raw.githubusercontent.com/felt-network/job-hunter-mcp/main/docs/icon.png', mimeType: 'image/png' }],
  packages: [{
    registryType: 'mcpb',
    identifier: `${repo}/releases/download/v${version}/job-hunter.mcpb`,
    fileSha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
    transport: { type: 'stdio' },
  }],
}, null, 2)}\n`)
