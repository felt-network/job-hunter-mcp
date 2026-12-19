import { Buffer } from './node/buffer.js'
import { CalendarSync, Vault } from '../src/calendar/sync.ts'
import { openDb } from '../src/db.ts'
import { fillDemo } from '../src/demo.ts'
import { Hunt } from '../src/hunt.ts'
import { webServer } from '../src/web.ts'

globalThis.Buffer = Buffer; globalThis.process = { env: {}, platform: 'browser' }
Number.prototype.unref = () => {} // a browser's timers are numbers
const offline = () => Promise.reject(new Error('This is a made-up hunt in your browser, so it can\'t look on the web. The real one can.'))
const hunt = new Hunt(openDb(':memory:')), vault = new Vault('/'), sync = new CalendarSync(hunt, vault)
fillDemo(hunt)
const server = webServer({ hunt, sync, vault, assets: '/', port: 4748, host: '127.0.0.1', token: null, demo: true, get: offline })

/** A stand-in for the person's own agent: told of each press the way a real one is, it does the thing and writes it down. */
hunt.sawAgent()
hunt.ear.listen(() => setTimeout(() => {
  hunt.ear.wasRead()
  for (const r of hunt.repliesToSend()) hunt.log({ job_id: r.job.id, kind: 'answered', text: `You wrote: ${r.answer}`, who: 'agent' })
  for (const j of hunt.approvedNotSent()) hunt.log({ job_id: j.id, kind: 'applied', text: 'Thank you for applying. We have received your application.', who: 'agent', told: [{ question: 'What are your salary expectations?', answer: 'Within the posted range' }, { question: 'I certify that the information in this application is true and complete.', answer: 'I agree' }] })
  for (const n of hunt.toNudge()) hunt.log({ job_id: n.job.id, kind: 'follow_up', text: 'Asked if there was any news.', who: 'agent' })
}, 1500))

const real = globalThis.fetch
const ours = path => typeof path === 'string' && /^\/(api|oauth|feed)\//.test(path)
const answer = async (path, init = {}) => {
  const body = init.body instanceof Blob ? new Uint8Array(await init.body.arrayBuffer()) : init.body ?? null
  const r = await server.ask(path, { method: init.method ?? 'GET', headers: Object.fromEntries(new Headers(init.headers ?? {})), body })
  return new Response([204, 303].includes(r.status) ? null : r.body, { status: r.status === 303 ? 204 : r.status, headers: r.headers })
}
globalThis.fetch = (path, init) => (ours(path) ? answer(path, init) : real(path, init))

/** The page listens for changes; here they come from the same tab. */
globalThis.EventSource = class {
  static CLOSED = 2
  readyState = 1
  constructor(path) { void server.ask(path, {}, (chunk) => { if (chunk.startsWith('data:')) this.onmessage?.({ data: chunk }) }).then((open) => { this.close = open.close; this.onopen?.() }) }
}

document.addEventListener('click', (e) => {
  const a = e.target instanceof Element ? e.target.closest('a[href]') : null, path = a?.getAttribute('href') ?? ''
  if (!ours(path)) return
  e.preventDefault()
  void answer(path).then(async (r) => {
    if (!r.ok) { alert((await r.json()).error); return }
    const at = URL.createObjectURL(await r.blob()), save = document.createElement('a')
    save.href = at; save.download = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'job-hunt'
    save.click(); setTimeout(() => URL.revokeObjectURL(at), 10_000)
  })
})

await import('../web/app.tsx')
