import { askAside } from '../src/web.ts'

globalThis.fetch = ((_: string, o: RequestInit) => new Promise((_done, fail) => { o.signal!.addEventListener('abort', () => fail(o.signal!.reason)) })) as typeof fetch
process.stdout.write(`answered ${await askAside(1, null, '/nowhere')}`)
