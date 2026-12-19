export const join = (...parts) => parts.filter(Boolean).join('/').replace(/\/{2,}/g, '/')
export const resolve = join
export const normalize = p => p
export const dirname = p => p.replace(/\/[^/]*$/, '') || '/'
export const extname = p => /\.[^./]*$/.exec(p)?.[0] ?? ''
