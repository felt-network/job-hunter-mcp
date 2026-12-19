import ICAL from 'ical.js'
import type { Meeting } from '../hunt.ts'
import { calendarFile, readEvents, readOne } from './ics.ts'
import type { Calendar, Found } from './sync.ts'

export type CalDavLogin = { kind: 'caldav', server: string, user: string, password: string, calendar: string, name: string }
export const ICLOUD = 'https://caldav.icloud.com/'

const tagged = (xml: string, name: string): string[] => [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'gi'))].map(m => m[1]!)
const text = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&#(x?[0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(n[0]!.toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : parseInt(n, 10))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&')

export class CalDav implements Calendar {
  readonly login: CalDavLogin
  private readonly get: typeof fetch
  constructor(login: CalDavLogin, get: typeof fetch = fetch) { this.login = login; this.get = get }

  private async send(method: string, url: string, o: { body?: string, depth?: string, headers?: Record<string, string> } = {}): Promise<Response> {
    let at = url
    for (let hop = 0; hop < 6; hop++) {
      const res = await this.get(at, {
        method, redirect: 'manual', signal: AbortSignal.timeout(25_000),
        headers: { authorization: `Basic ${Buffer.from(`${this.login.user}:${this.login.password}`).toString('base64')}`, 'user-agent': 'job-hunter-mcp', ...(o.body && method !== 'PUT' ? { 'content-type': 'application/xml; charset=utf-8' } : {}), ...(o.depth ? { depth: o.depth } : {}), ...o.headers },
        ...(o.body ? { body: o.body } : {}),
      })
      const to = res.headers.get('location')
      if (res.status < 300 || res.status >= 400 || !to) {
        if (res.status === 401 || (res.status === 403 && this.login.server === ICLOUD)) throw new Error(this.login.server === ICLOUD ? 'Apple refused the sign-in. It needs an app-specific password from account.apple.com, not the normal Apple password.' : 'The calendar server refused the user name or password.')
        return res
      }
      const next = new URL(to, at)
      if (next.protocol === 'http:' && new URL(at).protocol === 'https:') throw new Error('The calendar server tried to send the password over an unencrypted link, so I stopped.')
      if (!sameSite(next.hostname, new URL(url).hostname)) throw new Error(`The calendar server pointed at ${next.hostname}, a different site, so the password was not sent there.`)
      at = next.href
    }
    throw new Error('The calendar server kept redirecting.')
  }
  private async prop(url: string, depth: string, props: string): Promise<{ xml: string, url: string }> {
    const body = `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>`
    const res = await this.send('PROPFIND', url, { body, depth })
    if (res.status !== 207) throw new Error(`The calendar server answered ${res.status} where it should list calendars.`)
    return { xml: await res.text(), url: res.url || url }
  }

  async list(): Promise<{ url: string, name: string, colour: string | null }[]> {
    const { server } = this.login
    const href = (xml: string, prop: string) => { const block = tagged(xml, prop)[0]; return block ? tagged(block, 'href')[0] : undefined }
    let start = server
    let found = await this.prop(start, '0', '<d:current-user-principal/>').catch((e: Error) => { if (/refused/.test(e.message)) throw e; return null })
    if (!found || !href(found.xml, 'current-user-principal')) { start = new URL('/.well-known/caldav', server).href; found = await this.prop(start, '0', '<d:current-user-principal/>') }
    const who = href(found.xml, 'current-user-principal')
    if (!who) throw new Error('The server signed in but did not say whose calendars these are. Check the server address.')
    const principal = new URL(text(who), found.url).href
    const home = await this.prop(principal, '0', '<c:calendar-home-set/>')
    const at = href(home.xml, 'calendar-home-set')
    if (!at) throw new Error('That account has no calendars.')
    const base = new URL(text(at), principal).href
    const all = await this.prop(base, '1', '<d:displayname/><d:resourcetype/><c:supported-calendar-component-set/><a:calendar-color/><d:current-user-privilege-set/>')
    return tagged(all.xml, 'response').filter((r) => {
      const type = tagged(r, 'resourcetype')[0] ?? ''
      const holds = tagged(r, 'supported-calendar-component-set')[0]
      return /<(?:[\w-]+:)?calendar[\s/>]/i.test(type) && (holds === undefined || /name=["']VEVENT["']/i.test(holds))
    }).map(r => ({ url: new URL(text(tagged(r, 'href')[0]!), base).href, name: text(tagged(r, 'displayname')[0] ?? '').trim() || 'Calendar', colour: tagged(r, 'calendar-color')[0]?.slice(0, 7) ?? null }))
  }

  async busy(from: Date, to: Date) {
    const t = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
    const body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${t(from)}" end="${t(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`
    const res = await this.send('REPORT', this.login.calendar, { body, depth: '1' })
    if (res.status !== 207) throw new Error(`The calendar server answered ${res.status} when asked what's on the calendar.`)
    return tagged(await res.text(), 'calendar-data').flatMap(d => readEvents(text(d), from, to))
  }

  private at(m: Meeting): string { return m.cal_ref ?? new URL(`${m.uid.split('@')[0]}.ics`, this.login.calendar.endsWith('/') ? this.login.calendar : `${this.login.calendar}/`).href }

  async save(m: Meeting): Promise<string> {
    const url = this.at(m)
    const old = m.cal_ref ? await this.send('GET', url) : null
    let sequence = 0
    if (old?.status === 200) sequence = Number(new ICAL.Component(ICAL.parse(await old.text())).getFirstSubcomponent('vevent')?.getFirstPropertyValue('sequence') ?? 0) + 1
    const res = await this.send('PUT', url, { body: calendarFile([m], 'Job hunt', sequence).replace(/^(X-WR-CALNAME|REFRESH-INTERVAL|X-PUBLISHED-TTL).*\r\n/gm, ''), headers: { 'content-type': 'text/calendar; charset=utf-8'} })
    if (res.status >= 300) throw new Error(`The calendar server answered ${res.status} and did not save the event.`)
    return url
  }
  async remove(m: Meeting): Promise<void> {
    const res = await this.send('DELETE', this.at(m))
    if (res.status >= 300 && res.status !== 404 && res.status !== 410) throw new Error(`The calendar server answered ${res.status} and did not delete the event.`)
  }
  async find(m: Meeting): Promise<Found> {
    const res = await this.send('GET', this.at(m))
    if (res.status === 404 || res.status === 410) return { there: false }
    if (res.status !== 200) throw new Error(`The calendar server answered ${res.status} when asked for an event.`)
    const e = readOne(await res.text())
    return e ? { there: true, starts: e.starts, ends: e.ends } : { there: false }
  }
}

const site = (h: string) => h.split('.').slice(-2).join('.')
const sameSite = (a: string, b: string) => a === b || (!/^[\d.]+$/.test(a) && site(a) === site(b))
