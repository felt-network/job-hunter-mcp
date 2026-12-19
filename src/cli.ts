const [major, minor] = process.versions.node.split('.').map(Number) as [number, number]
if (!process.versions.bun && (major < 22 || (major === 22 && minor < 13))) {
  console.error(`job-hunter-mcp needs Node 22.13 or newer, and this is ${process.versions.node}. Get it from https://nodejs.org.`)
  process.exit(1)
}
if (process.versions.bun) {
  try { await import('node:sqlite') }
  catch { console.error(`job-hunter-mcp can't run on Bun ${process.versions.bun}, which has no node:sqlite. Update it with: bun upgrade`); process.exit(1) }
}
const warn = process.emitWarning.bind(process)
process.emitWarning = ((w: string | Error, ...rest: unknown[]) => {
  if (String(rest[0]).includes('ExperimentalWarning') || (w as Error).name === 'ExperimentalWarning') return
  ;(warn as (...a: unknown[]) => void)(w, ...rest)
}) as typeof process.emitWarning
const { main } = await import('./main.ts')
main(process.argv.slice(2)).catch((e: Error) => { console.error(e.message); process.exit(1) })
