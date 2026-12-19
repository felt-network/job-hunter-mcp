import { Buffer } from './buffer.js'

export const randomUUID = () => globalThis.crypto.randomUUID()
export const randomBytes = n => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(n)))
const none = () => { throw new Error('This made-up hunt runs in your browser, so it can\'t do that.') }
export { none as createHash, none as timingSafeEqual }
