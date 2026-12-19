export const SIGN_IN_AGAIN = 'You\'ve been signed out. Sign in again in a new tab, then come back here. What you typed is still on this page.'
const NOT_NOW = 'Signing in isn\'t working right now, so nothing was changed. Try again in a moment.'

type Fetch = (path: string, init?: RequestInit) => Promise<Response>

/** A copy someone else hosts sits behind a sign-in that lasts minutes, so a page left open renews it and asks again. */
export function makeAsk(get: Fetch, onlyOne: <T>(job: () => Promise<T>) => Promise<T> = job => job()): { ask: Fetch, signInAt: () => string | null } {
  let at: string | null = null, renewing: Promise<'yes' | 'no' | 'later'> | null = null
  const renew = async (): Promise<'yes' | 'no' | 'later'> => {
    try {
      const r = await get('/api/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
      return r.ok || r.status === 409 ? 'yes' : r.status === 401 ? 'no' : 'later'
    }
    catch { return 'later' }
  }
  const door = async (r: Response): Promise<string | null> => {
    if (r.status !== 401) return null
    const d = await r.clone().json().catch(() => null) as { signIn?: unknown } | null
    return typeof d?.signIn === 'string' ? d.signIn : null
  }
  const ask: Fetch = async (path, init) => {
    const first = await get(path, init), shut = await door(first)
    if (shut === null) { if (first.ok) at = null; return first }
    const got = await (renewing ??= onlyOne(renew).finally(() => { renewing = null }))
    if (got === 'later') throw new Error(NOT_NOW)
    const again = got === 'yes' ? await get(path, init) : first
    at = await door(again)
    if (at !== null) throw new Error(SIGN_IN_AGAIN)
    return again
  }
  return { ask, signInAt: () => at }
}
