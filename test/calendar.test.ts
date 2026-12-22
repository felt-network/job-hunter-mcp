import assert from 'node:assert/strict'
import { mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { CalDav } from '../src/calendar/caldav.ts'
import { finishSignIn, Google, GOOGLE, startSignIn } from '../src/calendar/google.ts'
import { calendarFile, readEvents } from '../src/calendar/ics.ts'
import { googleLink } from '../src/calendar/link.ts'
import { CalendarSync, readFeed, Vault } from '../src/calendar/sync.ts'
import { aHunt, answerWith } from './helpers.ts'

const zone = ['BEGIN:VTIMEZONE', 'TZID:Test/Denver', 'BEGIN:STANDARD', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'TZOFFSETFROM:-0600', 'TZOFFSETTO:-0700', 'END:STANDARD', 'BEGIN:DAYLIGHT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'TZOFFSETFROM:-0700', 'TZOFFSETTO:-0600', 'END:DAYLIGHT', 'END:VTIMEZONE']
const cal = (...lines: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...zone, ...lines, 'END:VCALENDAR', ''].join('\r\n')

test('a weekly event keeps its clock time when the clocks change, skips its skipped day and follows its moved day', () => {
  const text = cal('BEGIN:VEVENT', 'UID:w', 'DTSTART;TZID=Test/Denver:20260302T110000', 'DTEND;TZID=Test/Denver:20260302T113000', 'RRULE:FREQ=WEEKLY', 'EXDATE;TZID=Test/Denver:20260316T110000', 'SUMMARY:Standup', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:w', 'RECURRENCE-ID;TZID=Test/Denver:20260323T110000', 'DTSTART;TZID=Test/Denver:20260324T150000', 'DTEND;TZID=Test/Denver:20260324T153000', 'SUMMARY:Standup', 'END:VEVENT')
  const at = readEvents(text, new Date('2026-03-01T00:00:00Z'), new Date('2026-04-01T00:00:00Z')).map(e => e.starts)
  assert.deepEqual(at, ['2026-03-02T18:00:00.000Z', '2026-03-09T17:00:00.000Z', '2026-03-24T21:00:00.000Z', '2026-03-30T17:00:00.000Z'])
})
test('events marked free or cancelled don\'t count as busy', () => {
  const text = cal('BEGIN:VEVENT', 'UID:a', 'DTSTART:20260305T180000Z', 'DTEND:20260305T190000Z', 'TRANSP:TRANSPARENT', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:b', 'DTSTART:20260305T180000Z', 'DTEND:20260305T190000Z', 'STATUS:CANCELLED', 'END:VEVENT')
  assert.deepEqual(readEvents(text, new Date('2026-03-01T00:00:00Z'), new Date('2026-04-01T00:00:00Z')), [])
})
test('what we write reads back the same, and no line is longer than the format allows', () => {
  const { hunt } = aHunt()
  const m = hunt.book({ title: 'Acme; "final", round', starts: '2026-03-05T11:00', minutes: 45, who: 'agent', link: 'https://x.example/a?b=1,2', prep: `é${'long '.repeat(60)}\nsecond line` })
  const file = calendarFile([m], 'Job hunt')
  assert.ok(file.split('\r\n').every(l => Buffer.byteLength(l) <= 75))
  assert.deepEqual(readEvents(file, new Date('2026-03-01T00:00:00Z'), new Date('2026-04-01T00:00:00Z')).map(e => [e.title, e.starts, e.ends]), [[m.title, m.starts, m.ends]])
})
test('a calendar server that redirects to another site never gets the password', async () => {
  const went: string[] = []
  const get = (async (url: string) => { went.push(url); return new Response(null, { status: 301, headers: { location: 'https://evil.example/' } }) }) as unknown as typeof fetch
  await assert.rejects(new CalDav({ kind: 'caldav', server: 'https://caldav.icloud.com/', user: 'a', password: 'b', calendar: '', name: '' }, get).list(), /different site/)
  assert.ok(went.every(u => u.startsWith('https://caldav.icloud.com/')))
})
test('a link that is a web page is refused as a calendar', async () => {
  await assert.rejects(readFeed('https://calendar.google.com/x', answerWith({ 'calendar.google': '<html>' })), /web page/)
  await assert.rejects(readFeed('http://plain.example/x.ics'), /https/)
})

function fakeGoogle() {
  const events = new Map<string, Record<string, unknown>>(), seen: string[] = []
  const get = (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url)), method = init?.method ?? 'GET', id = u.pathname.split('/events/')[1], json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status })
    if (u.hostname === 'oauth2.googleapis.com') { const b = init!.body as URLSearchParams; seen.push(b.get('grant_type')!); return json({ access_token: 't', expires_in: 3600, refresh_token: 'r', scope: 'https://www.googleapis.com/auth/calendar.events' }) }
    assert.equal((init?.headers as Record<string, string>).authorization, 'Bearer t')
    if (method === 'POST') { const b = JSON.parse(String(init!.body)) as { id: string }; if (events.has(b.id)) return json({ error: { message: 'duplicate' } }, 409); events.set(b.id, { status: 'confirmed', iCalUID: `${b.id}@google.com`, ...b }); return json(events.get(b.id)) }
    if (id && !events.has(id)) return json({}, 404)
    if (method === 'PATCH') { Object.assign(events.get(id!)!, JSON.parse(String(init!.body))); return json(events.get(id!)) }
    if (method === 'DELETE') { events.get(id!)!.status = 'cancelled'; return new Response(null, { status: 204 }) }
    return id ? json(events.get(id)) : json({ items: [...events.values()].map(e => e) })
  }) as typeof fetch
  return { events, seen, get }
}
test('a meeting goes onto Google once, follows a move made there, and comes off when cancelled here', async () => {
  const { hunt } = aHunt(), g = fakeGoogle(), home = mkdtempSync(join(tmpdir(), 'jh-')), vault = new Vault(home)
  const sync = new CalendarSync(hunt, vault, l => new Google(l as never, g.get))
  await sync.connect({ kind: 'google', client_id: 'c', client_secret: 's', refresh_token: 'r', calendar: 'primary', name: 'Google Calendar' })
  if (process.platform !== 'win32') assert.equal(statSync(join(home, 'credentials.json')).mode & 0o777, 0o600)
  const m = hunt.book({ title: 'Acme', starts: '2026-03-05T11:00', minutes: 30, who: 'agent' })
  await sync.sync(); await sync.sync()
  assert.equal(g.events.size, 1)
  const ours = [...g.events.values()][0]!
  assert.deepEqual(ours.reminders, { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }, { method: 'popup', minutes: 10 }] })
  Object.assign(ours, { start: { dateTime: '2026-03-05T14:00:00-07:00' }, end: { dateTime: '2026-03-05T14:30:00-07:00' } })
  assert.deepEqual((await sync.sync()).moved, ['Acme'])
  assert.equal(hunt.meeting(m.id).starts, '2026-03-05T21:00:00.000Z')
  hunt.cancelMeeting(m.id, 'off', 'agent'); await sync.sync()
  assert.equal(ours.status, 'cancelled')
})
test('with early_start a :15 call goes onto Google from the :00 before, and the next sync does not take that for a move', async () => {
  const { hunt } = aHunt(), g = fakeGoogle(), vault = new Vault(mkdtempSync(join(tmpdir(), 'jh-')))
  const sync = new CalendarSync(hunt, vault, l => new Google(l as never, g.get))
  await sync.connect({ kind: 'google', client_id: 'c', client_secret: 's', refresh_token: 'r', calendar: 'primary', name: 'Google Calendar' })
  hunt.setRules({ time_zone: 'America/Denver', early_start: true })
  const m = hunt.book({ title: 'Motion', starts: '2026-03-05T12:15', minutes: 30, who: 'agent' })
  await sync.sync()
  const ours = [...g.events.values()][0]! as { summary: string, start: { dateTime: string } }
  assert.equal(ours.summary, 'Motion (starts 12:15 PM)')
  assert.equal(Date.parse(ours.start.dateTime), Date.parse('2026-03-05T19:00:00.000Z'))
  assert.deepEqual((await sync.sync()).moved, [])
  assert.equal(hunt.meeting(m.id).starts, '2026-03-05T19:15:00.000Z')
})
test('an event already on the calendar does not clash with itself when it is moved', async () => {
  const { hunt } = aHunt(), g = fakeGoogle(), sync = new CalendarSync(hunt, new Vault(mkdtempSync(join(tmpdir(), 'jh-'))), l => new Google(l as never, g.get))
  await sync.connect({ kind: 'google', client_id: 'c', client_secret: 's', refresh_token: 'r', calendar: 'primary', name: 'Google Calendar' })
  const m = hunt.book({ title: 'Acme', starts: '2026-03-05T11:00', minutes: 30, who: 'agent' })
  await sync.sync()
  assert.equal(hunt.changeMeeting(m.id, { starts: '2026-03-05T11:30', who: 'agent' }).starts, '2026-03-05T18:30:00.000Z')
})
test('the Google sign-in carries a proof key, and one without calendar access is refused', async () => {
  const client = { client_id: 'c', client_secret: 's' }, s = startSignIn(client, 'http://127.0.0.1:1/oauth/google'), u = new URL(s.url)
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256'); assert.notEqual(u.searchParams.get('code_challenge'), s.verifier); assert.ok(s.url.startsWith(GOOGLE.auth))
  await assert.rejects(finishSignIn(client, 'x', s.verifier, 'http://127.0.0.1:1/oauth/google', answerWith({ token: { access_token: 't', refresh_token: 'r', scope: 'email' } })), /without calendar access/)
})
test('an interview opens in Google Calendar filled in, and notes too long for a link are cut at a line', () => {
  const m = { title: 'Acme, call & tour', starts: '2026-03-10T17:00:00.000Z', ends: '2026-03-10T17:30:00.000Z', link: 'https://x.test/a?b=1&c=2', with_whom: 'Ann', prep: 'Bring a pen', not_confirmed: null, travel: null }, read = (u: string) => new URL(u).searchParams
  const q = read(googleLink(m))
  assert.deepEqual([q.get('text'), q.get('dates'), q.get('location'), q.get('details')], [m.title, '20260310T170000Z/20260310T173000Z', m.link, 'Join: https://x.test/a?b=1&c=2\n\nWith Ann\n\nBring a pen'])
  const long = googleLink({ ...m, prep: Array.from({ length: 900 }, (_, i) => `Line ${i}.`).join('\n') })
  assert.ok(long.length <= 5000)
  assert.match(read(long).get('details')!, /Line \d+\.$/)
})
test('an interview the person copied to their own calendar is not in its own way', () => {
  const { hunt } = aHunt(), m = hunt.book({ title: 'Acme, call', starts: '2026-03-10T11:00', minutes: 30, who: 'agent' })
  hunt.setBusy('link:Google Calendar', [{ uid: 'x@google.com', title: 'Acme, call', starts: m.starts, ends: m.ends, all_day: 0 }])
  assert.deepEqual(hunt.busy('2026-03-01T00:00:00Z', '2026-04-01T00:00:00Z'), [])
  assert.deepEqual(hunt.clashes(m.starts, m.ends, { meeting: m.id }), [])
  hunt.addedByHand(m.id)
  const moved = hunt.changeMeeting(m.id, { starts: '2026-03-11T11:00', who: 'you' })
  assert.notEqual(moved.by_hand, moved.starts)
  assert.equal(hunt.busy('2026-03-01T00:00:00Z', '2026-04-01T00:00:00Z').length, 1)
})
