const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
export const crc32 = (data) => { let c = 0xffffffff; for (const b of typeof data === 'string' ? new TextEncoder().encode(data) : data) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const none = () => { throw new Error('This made-up hunt runs in your browser, so it can\'t do that.') }
export { none as gzipSync, none as gunzipSync }
