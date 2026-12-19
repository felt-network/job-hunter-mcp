import { Buffer } from './buffer.js'

/** Node's server, reduced to the one function the dashboard is: a request in, a response out. */
export function createServer(answer) {
  return {
    on: () => {}, once: () => {}, close: () => {}, listen: () => {},
    ask: (path, { method = 'GET', headers = {}, body = null } = {}, onWrite = null) => new Promise((done) => {
      const out = {}, gone = []
      let status = 200
      const res = {
        headersSent: false,
        setHeader: (k, v) => { out[k.toLowerCase()] = v },
        writeHead: (s, h = {}) => { status = s; for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = v; res.headersSent = true; if (onWrite) done({ close: () => { for (const f of gone) f() } }); return res },
        write: (chunk) => { onWrite?.(chunk); return true },
        end: (chunk) => { res.headersSent = true; done({ status, headers: out, body: chunk ?? null }) },
        on: () => {},
      }
      const req = { method, url: path, headers: { host: '127.0.0.1', ...headers }, on: (name, f) => { if (name === 'close') gone.push(f) }, async* [Symbol.asyncIterator]() { if (body !== null) yield Buffer.from(body) } }
      answer(req, res)
    }),
  }
}
