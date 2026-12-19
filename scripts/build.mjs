import { build } from 'esbuild'
import { chmodSync, copyFileSync, mkdirSync, rmSync } from 'node:fs'

rmSync('dist', { recursive: true, force: true })
mkdirSync('dist/web', { recursive: true })
const shared = { bundle: true, logLevel: 'warning', legalComments: 'eof' }
await build({ ...shared, entryPoints: { cli: 'src/cli.ts' }, outdir: 'dist', platform: 'node', target: 'node22', format: 'esm', splitting: true, banner: { js: '#!/usr/bin/env node\nimport { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' } })
await build({ ...shared, entryPoints: ['web/app.tsx', 'web/app.css'], outdir: 'dist/web', platform: 'browser', target: 'es2022', format: 'esm', minify: true, jsx: 'automatic', jsxImportSource: 'preact', loader: { '.woff2': 'copy' }, assetNames: '[name]' })
for (const f of ['index.html', 'icon.svg', 'app.webmanifest']) copyFileSync(`web/${f}`, `dist/web/${f}`)
chmodSync('dist/cli.js', 0o755)
