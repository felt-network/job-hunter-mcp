import { nextResume, settleResume } from './resume.ts'
import { UNDO_MS } from './ear.ts'
import { DOCX, resumeFile, resumeName } from './docx.ts'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createServer as createProbe } from 'node:net'
import { extname, join, normalize } from 'node:path'
import { z } from 'zod'
import { cornersDue, keepCorner, openedCorner } from './corners.ts'
import { changed, sawTakenOff, sayChanged, takenOff } from './waiting.ts'
import { behind, broughtUpToDate, noLongerPosted, posted } from './posted.ts'
import { appliedAt, addBoards, boards, dropPage, follow, grown, lookedAt, READY, pages, pagesDue, readPosting, rememberPosted, searches, unfollow } from './boards.ts'
import { backup, lookInside, restore } from './backup.ts'
import { copies, copyToday, keepCopy, MENDED, readCopy } from './copies.ts'
import { CalDav, ICLOUD } from './calendar/caldav.ts'
import { finishSignIn, Google, type GoogleClient, startSignIn } from './calendar/google.ts'
import { calendarFile } from './calendar/ics.ts'
import type { CalendarSync, Vault } from './calendar/sync.ts'
import { EVENT_KINDS, type Hold, type Hunt, Refusal, type Tab, TABS } from './hunt.ts'
import { claimDue, claimFiled, claimOpen, claimWeek, contacts, pickFor } from './contacts.ts'
import { contactsCsv, exportCsv, exportJson, importText } from './import.ts'
import { type Insights, insights, quietBefore } from './insights.ts'
import { changeSchema } from './rules.ts'
import { missingBasics } from './basics.ts'
import { landOf } from './land.ts'
import { boardOf, catches, readPay } from './text.ts'
import { addDays, localDate } from './time.ts'
import type { Phone } from './phone.ts'
import { hunterServer, VERSION } from './tools.ts'

const NOT_YET = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Job hunter</title><body style="font:18px/1.5 system-ui;margin:3rem 1.5rem;max-width:34rem"><h1 style="font-size:1.6rem">This phone isn\'t signed in</h1><p>On your computer, open <b>Setup</b>, then <b>Your phone</b>, and point this phone\'s camera at the code there.</p>'
const AT_THE_COMPUTER = /^\/(mcp|oauth\/.*|api\/(step-aside|restore|backup|export.*|do\/(phone|import|caldav_list|caldav_connect|google_client|google_calendars?|disconnect_calendar|add_feed|drop_feed)))$/
export type WebOptions = { hunt: Hunt, sync: CalendarSync, vault: Vault, assets: string, port: number, host: string, token: string | null, phone?: Phone, on_phone?: boolean, demo?: boolean, home?: string, stepAside?: () => void, get?: typeof fetch, public_url?: string | null }

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])
export const isLoopback = (h: string): boolean => LOOPBACK.has(h)
export function publicUrl(at: string | undefined): string | null {
  if (!at) return null
  const u = URL.canParse(at) ? new URL(at) : null
  if (u?.protocol !== 'https:' || u.pathname !== '/' || u.search || u.hash || u.username) throw new Error('JOB_HUNTER_PUBLIC_URL should be where they open the dashboard, with nothing after the name, like https://jobs.example.com.')
  return u.origin
}
const MOST_BODY = 12_000_000, MOST_BACKUP = 500_000_000, BACKUP = 'application/x-job-hunt-backup'
const RECENT = 300

class Http extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const id = z.object({ id: z.number().int() })
const FOR_AGENT = new Set(['answer_ask', 'wish', 'reopen_ask', 'decide', 'nudge', 'add_job', 'reschedule'])
const oauth = new Map<string, { verifier: string, client: GoogleClient, redirect: string, at: number }>()

export function webServer(o: WebOptions): Server {
  const { hunt, sync, vault } = o, get = o.get ?? fetch, here = o.public_url ?? `http://127.0.0.1:${o.port}`
  const live = new Set<ServerResponse>()
  const feedToken = () => { const t = hunt.setting('feed_token'); if (t) return t; const n = randomBytes(24).toString('base64url'); hunt.set('feed_token', n); return n }
  const changes = () => `${hunt.ear.listening}:${hunt.version()}:${(hunt.db.prepare('select total_changes() n').get() as { n: number }).n}`
  let last = changes(), kept: { at: string, value: Insights } | null = null
  const numbers = (): Insights => { const at = `${changes()}:${hunt.now().toISOString().slice(0, 13)}`; if (kept?.at !== at) kept = { at, value: insights(hunt) }; return kept.value }
  const cutoff = () => quietBefore(hunt.now(), numbers().quiet_after)
  const beat = setInterval(() => { const now = changes(); if (now !== last) { last = now; for (const r of live) r.write('data: changed\n\n') } }, 700)
  const keep = setInterval(() => { for (const r of live) r.write(': still here\n\n') }, 25_000)
  const copy = () => { if (o.home && !o.demo && !o.on_phone) { try { copyToday(hunt, o.home) } catch (e) { console.error(`job-hunter-mcp: today's copy could not be made. ${(e as Error).message}`) } } }
  copy()
  const step = setInterval(() => { copy(); const s = sync.status(); if (s.kind === 'google' || s.kind === 'caldav' || s.read_only.length) void sync.sync() }, 5 * 60_000)

  const state = () => {
    const now = hunt.now(), day = 86_400_000
    return {
      now: now.toISOString(), version: VERSION, demo: o.demo ?? false, set_up: hunt.isSetUp(), agent_seen: hunt.agentSeen(), has_resume: hunt.resume() !== null, next_resume: nextResume(hunt), asked: hunt.asked(), mail_read: hunt.mailRead(), hours_guessed: hunt.hoursGuessed(), zone_doubt: hunt.zoneDoubt(), rules: hunt.rules(), counts: hunt.tabCounts(cutoff()), stopped: hunt.stoppedBy(), mended: hunt.setting(MENDED), offered: hunt.offers(), took: hunt.took(), asks: hunt.openAsks().map(a => ({ ...a, said: hunt.saidSince(a).map(x => ({ question: x.question, answer: x.private ? 'saved' : x.answer })) })), to_send: hunt.repliesToSend().map(r => ({ ...r, unsure: hunt.ear.mayHaveGone('reply', r.id), has_it: hunt.ear.hasIt('reply', r.id) })), listening: hunt.ear.listening, wish: hunt.wish(), looking: hunt.looking(), just_said: hunt.justSaid(), went: hunt.wentOut(new Date(now.getTime() - day).toISOString()), to_nudge: hunt.toNudge().map(n => n.job.id), to_apply: hunt.approvedNotSent().map(j => j.id), started: hunt.approvedNotSent().filter(j => hunt.ear.hasIt('apply', j.id)).map(j => j.id), taken_off: takenOff(hunt), hand: ((at) => hunt.handedOver().map(j => ({ ...j, changed: at.get(j.id) ?? null })).sort((a, b) => Number(b.changed !== null) - Number(a.changed !== null)))(new Map(changed(hunt).map(c => [c.job.id, sayChanged(c)]))), to_decide: (d => ({ rows: d.rows.slice(0, 5), total: d.total }))(hunt.toDecide()), gaps: hunt.gaps(), full: hunt.full(),
      owed: hunt.owedReplies(), unsettled: hunt.unsettled(), tasks: hunt.openTasks(), unfinished: hunt.unfinishedMeetings(), meetings: hunt.meetings(now.toISOString(), new Date(now.getTime() + 14 * day).toISOString()).filter(m => m.state === 'booked').map(m => ({ ...m, job: m.job_id ? hunt.job(m.job_id) : null })),
      unsure: hunt.unsureAnswers().map(a => ({ id: a.id, question: a.question, answer: a.private ? null : a.answer, note: a.private ? null : a.note, from: a.said_by })),
      holds: held(), offers: named(hunt.looseOffers()), recent: hunt.recent(RECENT).map(e => ({ ...e, text: e.text.length > 220 ? `${e.text.slice(0, 219).trimEnd()}…` : e.text })), calendar: sync.status(), boards: boards(hunt).length, pages_due: pagesDue(hunt), searches: searches(hunt), corners: cornersDue(hunt).slice(0, 4), claim: claimOpen(hunt), old_profiles: behind(hunt).map(p => p.name),
    }
  }
  const held = () => named(hunt.holds())
  const named = (of: Hold[]) => of.map(h => ({ ...h, company: h.job_id ? hunt.job(h.job_id).company : null, notes: h.job_id !== null && hunt.job(h.job_id).notes !== null }))
  const setup = () => {
    const base = here, s = vault.read()
    return { on_phone: o.on_phone ?? false, phone: o.phone ? { on: o.phone.on(), links: o.phone.links(), wall: o.phone.wall } : null, hosted: o.public_url ? new URL(o.public_url).host : null, url: base, mcp: `${base}/mcp`, feed: `${base}/feed/${feedToken()}.ics`, calendar: sync.status(), google_ready: googleClient() !== null, google_redirect: `${base}/oauth/google`, boards: boards(hunt), pages: pages(hunt), ready: READY, grown: grown(hunt), applied: appliedAt(hunt).length, home: o.demo ? null : hunt.setting('home'), feeds: (s.read_only ?? []).map(r => r.name), copies: o.home && !o.demo && !o.on_phone ? copies(o.home) : [] }
  }
  const googleClient = (): GoogleClient | null => {
    const env = process.env.JOB_HUNTER_GOOGLE_CLIENT_ID, secret = process.env.JOB_HUNTER_GOOGLE_CLIENT_SECRET
    return env && secret ? { client_id: env, client_secret: secret } : vault.read().google_client ?? null
  }

  const actions: Record<string, (body: unknown) => unknown> = {
    rules: b => hunt.setRules(changeSchema.parse(b)),
    claim_filed: b => claimFiled(hunt, z.object({ to: z.string() }).parse(b).to),
    phone: async (b) => { const { on } = z.object({ on: z.boolean() }).parse(b); if (!o.phone) throw new Refusal('This is switched on and off at the computer.'); await o.phone.turn(on) },
    answer_ask: (b) => { const a = id.extend({ answer: z.string() }).parse(b); return hunt.answerAsk(a.id, a.answer) },
    wish: b => hunt.wishFor(z.object({ text: z.string() }).parse(b).text),
    sent_it: (b) => { const a = id.extend({ words: z.string() }).parse(b); return hunt.sentIt(a.id, a.words) },
    reopen_ask: (b) => { const a = id.parse(b).id; if (hunt.ear.hasIt('reply', a)) throw new Refusal('Your agent already has this reply, so it may be on its way. This changes to Sent once it goes.'); hunt.reopenAsk(a) },
    decide: (b) => { const d = z.object({ job_id: z.number().int(), say: z.enum(['Apply', 'Skip']).nullable() }).parse(b); if (d.say !== 'Apply' && hunt.ear.hasIt('apply', d.job_id)) throw new Refusal('Your agent has already started on this one, so it may be on its way. This changes to Applied once it goes in.'); return hunt.decide(d.job_id, d.say) },
    add_task: (b) => { const t = z.object({ job_id: z.number().int(), what: z.string(), due: z.string().optional(), link: z.string().optional() }).parse(b); if (t.link && !URL.canParse(t.link)) throw new Refusal('That link isn\'t a web address.'); return hunt.addTask(t) },
    reschedule: (b) => { const r = hunt.reschedule(id.parse(b).id, 'you'); return { id: r.reply.id, to: r.reply.to_whom, text: r.reply.answer, state: r.meeting.state } },
    settle_task: (b) => { const t = id.extend({ how: z.enum(['done', 'dropped', 'open']) }).parse(b); return hunt.settleTask(t.id, t.how, 'you') },
    note_task: (b) => { const t = id.extend({ prep: z.string() }).parse(b); return hunt.noteTask(t.id, t.prep, 'you') },
    note_job: (b) => { const j = id.extend({ prep: z.string() }).parse(b); return hunt.noteJob(j.id, j.prep, 'you') },
    nudge: (b) => { const n = z.object({ job_id: z.number().int(), on: z.boolean() }).parse(b); return hunt.nudge(n.job_id, n.on) },
    drop_ask: b => hunt.dropAsk(id.parse(b).id),
    save_resume: b => hunt.saveResume(z.object({ text: z.string() }).parse(b).text, 'you'),
    settle_resume: b => settleResume(hunt, z.object({ use: z.boolean() }).parse(b).use),
    confirm_answers: (b) => { hunt.confirmAnswers(z.object({ ids: z.array(z.number().int()) }).parse(b).ids) },
    save_answer: (b) => { const a = z.object({ question: z.string(), answer: z.string(), private: z.boolean(), about: z.string().nullish(), note: z.string().optional() }).parse(b); return hunt.saveAnswer({ ...a, about: a.about ?? null, said_by: 'you' }) },
    forget_answer: b => hunt.forgetAnswer(id.parse(b).id),
    read_link: async (b) => {
      const { url } = z.object({ url: z.string() }).parse(b)
      if (!URL.canParse(url)) throw new Refusal('That link isn\'t a web address.')
      const l = await readPosting(get, url)
      if (!l) return { read: false }
      rememberPosted(hunt, l)
      return { read: true, company: l.company, role: l.role, place: [l.place, l.remote && !/\bremote\b/i.test(l.place) ? 'remote' : null].filter(Boolean).join(', '), description: l.text ?? '', url: l.url }
    },
    add_job: async (b) => { const j = z.object({ company: z.string(), role: z.string(), url: z.string().optional(), source: z.string().optional(), place: z.string().optional(), description: z.string().optional() }).parse(b); if (j.url && !URL.canParse(j.url)) throw new Refusal('That link isn\'t a web address.'); const pay = readPay(j.description ?? ''); const made = hunt.saveJob({ ...j, ...(pay && { pay_min: pay.min, pay_max: pay.max, pay_currency: pay.currency, pay_per: pay.per }) }, 'you'); if (j.url && boardOf(j.url)) await addBoards(hunt, [j.url], get); return made },
    settle_reply: (b) => { const r = z.object({ id: z.number().int(), how: z.enum(['answered', 'waiting', 'nothing']) }).parse(b); hunt.settleReply(r.id, r.how, 'you') },
    have_it: (b) => { const h = z.object({ job_id: z.number().int(), ask: z.string(), have: z.string().nullable() }).parse(b); return hunt.haveIt(h.job_id, h.ask, h.have) },
    log: (b) => { const e = z.object({ job_id: z.number().int(), kind: z.enum(EVENT_KINDS), text: z.string(), at: z.string().optional(), person: z.string().optional(), needs_reply: z.boolean().optional(), asked: z.string().optional(), hear_by: z.string().optional() }).parse(b); return hunt.log({ ...e, who: 'you' }) },
    text_opened: (b) => { const t = id.extend({ words: z.string() }).parse(b); return hunt.textOpened(t.id, t.words) },
    text_went: (b) => { const t = id.extend({ how: z.enum(['yes', 'not_yet', 'no']) }).parse(b); return hunt.textWent(t.id, t.how) },
    text_unsent: b => hunt.textUnsent(id.parse(b).id),
    reword: (b) => { const e = z.object({ id: z.number().int(), text: z.string() }).parse(b); hunt.reword(e.id, e.text) },
    offer: (b) => { const { id: n, ...o } = id.extend({ pay: z.string(), starts: z.string(), answer_by: z.string(), rest: z.string() }).partial({ pay: true, starts: true, answer_by: true, rest: true }).parse(b); return hunt.setOffer(n, o) },
    mended_seen: () => { hunt.set(MENDED, null); return {} },
    take_back: b => hunt.takeBack(id.parse(b).id, 'you'),
    join: (b) => { const j = z.object({ id: z.number().int(), keep: z.number().int() }).parse(b); return hunt.join(j.id, j.keep, 'you') },
    remove_job: b => hunt.removeJob(id.parse(b).id),
    book: async (b) => { const m = hunt.book({ ...z.object({ title: z.string(), starts: z.string(), minutes: z.number().int().min(5).max(600), job_id: z.number().int().optional(), link: z.string().optional(), travel: z.number().int().min(0).max(600).optional(), with_whom: z.string().optional(), prep: z.string().optional(), anyway: z.string().optional() }).parse(b), who: 'you' }); await push(); return hunt.meeting(m.id) },
    change_meeting: async (b) => { const { id: n, ...c } = id.extend({ title: z.string().optional(), starts: z.string().optional(), minutes: z.number().int().optional(), link: z.string().optional(), travel: z.number().int().min(0).max(600).optional(), with_whom: z.string().optional(), prep: z.string().optional(), not_confirmed: z.string().optional(), anyway: z.string().optional() }).parse(b); hunt.changeMeeting(n, { ...c, who: 'you' }); await push(); return hunt.meeting(n) },
    cancel_meeting: async (b) => { const c = id.extend({ why: z.string() }).parse(b); hunt.cancelMeeting(c.id, c.why, 'you'); await push() },
    finish_meeting: (b) => { const c = id.extend({ how: z.enum(['done', 'missed']), text: z.string(), asked: z.string().optional(), hear_by: z.string().optional() }).parse(b); return hunt.finishMeeting(c.id, c.how, c.text.trim() || (c.how === 'done' ? 'It took place' : 'It didn\'t happen'), 'you', c.asked, c.hear_by) },
    release_hold: b => hunt.releaseHolds({ ids: [id.parse(b).id] }),
    sync: () => sync.sync(),
    caldav_list: async (b) => {
      const l = z.object({ apple: z.boolean(), server: z.string().optional(), user: z.string().min(1), password: z.string().min(1) }).parse(b)
      return new CalDav({ kind: 'caldav', server: serverAt(l), user: l.user.trim(), password: l.apple ? l.password.replace(/\s/g, '') : l.password, calendar: '', name: '' }, get).list()
    },
    caldav_connect: async (b) => {
      const l = z.object({ apple: z.boolean(), server: z.string().optional(), user: z.string(), password: z.string(), calendar: z.string().url(), name: z.string() }).parse(b)
      await sync.connect({ kind: 'caldav', server: serverAt(l), user: l.user.trim(), password: l.apple ? l.password.replace(/\s/g, '') : l.password, calendar: l.calendar, name: l.apple ? `Apple Calendar, ${l.name}` : l.name })
    },
    google_client: (b) => { const c = z.object({ client_id: z.string().trim().regex(/\.apps\.googleusercontent\.com$/, 'A client ID ends in .apps.googleusercontent.com'), client_secret: z.string().trim().min(8) }).parse(b); vault.write({ ...vault.read(), google_client: c }) },
    google_calendars: async () => { const c = vault.read().calendar; return c?.kind === 'google' ? new Google(c, get).list() : [] },
    google_calendar: async (b) => { const c = z.object({ url: z.string(), name: z.string() }).parse(b), cur = vault.read().calendar; if (cur?.kind !== 'google') throw new Refusal('Google Calendar isn\'t connected.'); await sync.connect({ ...cur, calendar: c.url, name: `Google Calendar, ${c.name}` }) },
    disconnect_calendar: () => sync.disconnect(),
    they_asked: (b) => { const t = z.object({ job_id: z.number().int(), asked: z.string() }).parse(b); return hunt.theyAsked(t.job_id, t.asked) },
    by_hand: b => hunt.addedByHand(id.parse(b).id),
    add_feed: async (b) => { const f = z.object({ url: z.string(), name: z.string().min(1) }).parse(b); return { entries: await sync.addFeed(f.url, f.name.trim()) } },
    drop_feed: b => sync.dropFeed(z.object({ name: z.string() }).parse(b).name),
    add_boards: b => addBoards(hunt, z.object({ names: z.array(z.string()).min(1).max(50) }).parse(b).names, get, 600_000),
    posted_now: b => broughtUpToDate(hunt, [z.object({ name: z.string(), url: z.string().optional().transform(u => u || undefined) }).parse(b)]),
    saw_taken_off: () => sawTakenOff(hunt),
    posted_gone: b => noLongerPosted(hunt, z.object({ name: z.string() }).parse(b).name),
    looked_page: b => lookedAt(hunt, id.parse(b).id),
    opened_corner: b => openedCorner(hunt, z.object({ site: z.string().max(80) }).parse(b).site) !== null,
    keep_corner: (b) => { const c = z.object({ site: z.string().max(80), keep: z.boolean() }).parse(b); return keepCorner(hunt, c.site, c.keep) !== null },
    drop_page: b => dropPage(hunt, id.parse(b).id),
    starter_boards: b => ({ added: follow(hunt, z.object({ which: z.enum(['tech', 'everyday', 'applied']) }).parse(b).which) }),
    drop_board: (b) => { const x = z.object({ ats: z.string(), board: z.string() }).parse(b); return unfollow(hunt, x.ats, x.board) },
    import: (b) => { const { text, ...how } = z.object({ text: z.string(), look: z.boolean().optional(), day_first: z.boolean().optional() }).parse(b); return importText(hunt, text, how) },
  }
  const serverAt = (l: { apple: boolean, server?: string | undefined }): string => {
    if (l.apple) return ICLOUD
    const at = l.server?.trim() ?? ''
    if (!URL.canParse(at)) throw new Refusal('The server address should look like https://caldav.example.com/.')
    const u = new URL(at)
    if (u.protocol !== 'https:' && !isLoopback(u.hostname)) throw new Refusal('The server address has to start with https://, so the password isn\'t sent in the open.')
    return u.href
  }
  const push = async () => { const k = sync.status().kind; if (k === 'google' || k === 'caldav') await sync.sync() }

  const allowed = (req: IncomingMessage, url: URL, res: ServerResponse): boolean => {
    const host = (req.headers.host ?? '').replace(/:\d+$/, '')
    if (o.token === null) { if (!isLoopback(host)) throw new Http(403, 'This dashboard only answers on this computer.') }
    const origin = req.headers.origin
    if (origin && origin !== 'null' && origin !== o.public_url && new URL(origin).host !== req.headers.host) throw new Http(403, 'Another site tried to use this dashboard.')
    if (origin === 'null' && req.method !== 'GET') throw new Http(403, 'Another site tried to use this dashboard.')
    if (req.headers['sec-fetch-site'] === 'cross-site' && (url.pathname.startsWith('/api') || url.pathname === '/mcp')) throw new Http(403, 'Another site tried to use this dashboard.')
    if (o.token === null) return true
    const same = (t: string | null | undefined) => { const a = Buffer.from(t ?? ''), b = Buffer.from(o.token!); return a.length === b.length && timingSafeEqual(a, b) }
    if (same(url.searchParams.get('token')) && req.method === 'GET') {
      res.writeHead(303, { 'set-cookie': `job_hunter=${encodeURIComponent(o.token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`, location: '/' }).end()
      return false
    }
    if (same(req.headers.authorization?.replace(/^Bearer /, ''))) return true
    const cookie = /(?:^|; )job_hunter=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]
    if (same(cookie === undefined ? null : decodeURIComponent(cookie))) return true
    throw new Http(401, 'Open the link with the token in it that job-hunter-mcp printed when it started.')
  }

  const bytes = async (req: IncomingMessage, type: string, most: number): Promise<Buffer> => {
    if ((req.headers['content-type'] ?? '').split(';')[0]!.trim() !== type) throw new Http(415, `Send ${type}.`)
    const parts: Buffer[] = []
    let size = 0
    for await (const c of req as AsyncIterable<Buffer>) { size += c.length; if (size > most) throw new Http(413, 'That is too big.'); parts.push(c) }
    return Buffer.concat(parts)
  }
  const body = async (req: IncomingMessage): Promise<unknown> => {
    const t = (await bytes(req, 'application/json', MOST_BODY)).toString('utf8')
    return t === '' ? {} : JSON.parse(t)
  }

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://local'), path = url.pathname, q = url.searchParams
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('referrer-policy', 'no-referrer')
    res.setHeader('content-security-policy', 'default-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; frame-ancestors \'none\'; base-uri \'none\'; form-action \'self\'')
    const send = (data: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(data ?? { ok: true })) }
    const feed = /^\/feed\/([\w-]+)\.ics$/.exec(path)
    if (feed) {
      if (feed[1] !== hunt.setting('feed_token')) throw new Http(404, 'No such calendar.')
      const from = new Date(hunt.now().getTime() - 60 * 86_400_000).toISOString()
      res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-cache' }).end(calendarFile(hunt.meetings(from, '2100-01-01T00:00:00.000Z').map(m => hunt.forCalendar(m)), 'Job hunt', Math.floor(hunt.now().getTime() / 60_000) % 1_000_000))
      return
    }
    if (path === '/api/hello') { send({ app: 'job-hunter-mcp', version: VERSION, ...(o.home ? { hunt: huntAt(o.home) } : {}) }); return }
    if (!allowed(req, url, res)) return
    if (o.on_phone && AT_THE_COMPUTER.test(path)) throw new Http(403, 'Do this one at the computer.')
    if (path === '/mcp') {
      const server = hunterServer({ hunt, sync, who: 'agent', dashboard: () => here, get })
      const t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
      res.on('close', () => { void t.close(); void server.close() })
      await server.connect(t as never)
      await t.handleRequest(req, res, req.method === 'POST' ? await body(req) : undefined)
      return
    }
    if (path === '/oauth/google/start') {
      const client = googleClient()
      if (!client) throw new Http(400, 'There is no Google client yet. Add one on the Setup page.')
      const redirect = `${here}/oauth/google`, s = startSignIn(client, redirect)
      oauth.set(s.state, { verifier: s.verifier, client, redirect, at: Date.now() })
      res.writeHead(303, { location: s.url }).end()
      return
    }
    if (path === '/oauth/google') {
      const s = oauth.get(q.get('state') ?? '')
      oauth.delete(q.get('state') ?? '')
      if (!s || Date.now() - s.at > 15 * 60_000) { res.writeHead(303, { location: `/#/setup?problem=${encodeURIComponent('That sign-in with Google ran out. Press Google again.')}` }).end(); return }
      if (q.get('error')) { res.writeHead(303, { location: `/#/setup?problem=${encodeURIComponent('Google says the sign-in was cancelled.')}` }).end(); return }
      try { await sync.connect({ kind: 'google', ...s.client, refresh_token: await finishSignIn(s.client, q.get('code') ?? '', s.verifier, s.redirect, get), calendar: 'primary', name: 'Google Calendar' }) }
      catch (e) { res.writeHead(303, { location: `/#/setup?problem=${encodeURIComponent((e as Error).message)}` }).end(); return }
      res.writeHead(303, { location: '/#/setup?connected=google' }).end()
      return
    }
    if (path === '/api/live') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }).write('retry: 2000\n\n')
      live.add(res); req.on('close', () => live.delete(res))
      return
    }
    if (path === '/api/step-aside') {
      const b = z.object({ version: z.string(), home: z.string() }).parse(await body(req))
      if (!o.stepAside || b.home !== o.home || !newer(b.version, VERSION)) throw new Http(409, 'This copy is staying.')
      res.on('finish', () => { setImmediate(o.stepAside!) })
      send({ ok: true })
      return
    }
    if (path === '/api/restore') {
      if (req.method !== 'POST') throw new Http(405, 'Use POST.')
      const name = q.get('copy'), file = name === null ? await bytes(req, BACKUP, MOST_BACKUP) : o.home ? readCopy(o.home, name) : null
      if (!file) throw new Http(404, 'That copy is gone.')
      if (q.has('look')) { send({ ...lookInside(file), here: hunt.allJobs().length }); return }
      lookInside(file)
      const was = o.home ? keepCopy(hunt, o.home) : null
      send({ ...restore(hunt, file), was })
      return
    }
    if (path.startsWith('/api/do/')) {
      if (req.method !== 'POST') throw new Http(405, 'Use POST.')
      const run = Object.hasOwn(actions, path.slice(8)) ? actions[path.slice(8)] : undefined
      if (!run) throw new Http(404, 'No such action.')
      send(await run(await body(req)))
      if (FOR_AGENT.has(path.slice(8))) hunt.ear.soon(path.slice(8) === 'wish' ? 0 : UNDO_MS)
      return
    }
    if (path.startsWith('/api/')) {
      if (req.method !== 'GET') throw new Http(405, 'Use GET.')
      if (path === '/api/state') { send(state()); return }
      if (path === '/api/insights') { send(numbers()); return }
      if (path === '/api/setup') { send(setup()); return }
      if (path === '/api/answers') { const answers = hunt.answers(); send({ answers, missing: missingBasics(answers, landOf(hunt.rules())), resume: hunt.resume(), posted: posted(hunt) }); return }
      if (path === '/api/jobs') { const tab = q.get('tab'); if (tab === 'rejected' && !q.get('text')) { send(hunt.nos(cutoff(), 60, Number(q.get('offset') ?? 0))); return } send(hunt.jobs({ ...(q.get('text') ? { text: q.get('text')! } : {}), ...(TABS.includes(tab as Tab) ? { tab: tab as Tab, quietBefore: cutoff() } : {}), limit: 60, offset: Number(q.get('offset') ?? 0) })); return }
      const one = /^\/api\/jobs\/(\d+)$/.exec(path)
      if (one) { const n = Number(one[1]), job = hunt.job(n); send({ job, catches: catches(job.description ?? ''), events: hunt.jobEvents(n), meetings: hunt.jobMeetings(n), others: hunt.check({ company: job.company }).at_company.filter(j => j.id !== n) }); return }
      if (path === '/api/calendar') {
        const from = new Date(q.get('from') ?? ''), to = new Date(q.get('to') ?? '')
        if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new Http(400, 'from and to are needed.')
        const meetings = hunt.meetings(from.toISOString(), to.toISOString()).filter(m => m.state !== 'cancelled'), ours = new Set(meetings.map(m => m.uid))
        send({ meetings, holds: held(), busy: hunt.busy(from.toISOString(), to.toISOString()).filter(b => !ours.has(b.uid)) })
        return
      }
      if (path === '/api/backup') { res.writeHead(200, { 'content-type': BACKUP, 'content-disposition': `attachment; filename="job-hunt-${localDate(hunt.now(), hunt.rules().time_zone)}.db"` }).end(backup(hunt)); return }
      if (path === '/api/resume.docx') {
        const cv = hunt.resume()
        if (!cv) throw new Http(404, 'No resume is saved.')
        const name = resumeName(cv.text, landOf(hunt.rules()).cv === 'CV' ? 'CV' : 'Resume')
        res.writeHead(200, { 'content-type': DOCX, 'content-disposition': `attachment; filename="${name.normalize('NFD').replace(/[^\x20-\x7e]/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}` }).end(resumeFile(cv.text, /^America\//.test(hunt.rules().time_zone))); return
      }
      if (path === '/api/contacts' || path === '/api/contacts.csv') {
        const claiming = hunt.rules().claiming, today = hunt.today(), week = claimWeek(claiming ?? { place: '', week_starts: 'sun', files_on: 'sun', contacts: null, page: null }, today)
        if (path === '/api/contacts') { const from = q.get('from') ?? week.from, to = q.get('to') ?? addDays(from, 6); const rows = contacts(hunt, from, to); send({ claiming, from, to, due: claimDue(hunt), pick: pickFor(hunt, rows), rows }); return }
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="work-search-log.csv"' }).end(contactsCsv(contacts(hunt, q.get('from') ?? '2000-01-01', q.get('to') ?? today))); return
      }
      if (path === '/api/export.csv') { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="job-hunt.csv"' }).end(exportCsv(hunt)); return }
      if (path === '/api/export.json') { res.writeHead(200, { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="job-hunt.json"' }).end(JSON.stringify(exportJson(hunt), null, 2)); return }
      throw new Http(404, 'No such page.')
    }
    if (o.on_phone && path === '/app.webmanifest') { res.writeHead(200, { 'content-type': TYPES['.webmanifest']!, 'cache-control': 'no-store' }).end(JSON.stringify({ ...JSON.parse(readFileSync(join(o.assets, 'app.webmanifest'), 'utf8')) as object, start_url: `/?token=${o.token}` })); return }
    const file = normalize(path === '/' ? '/index.html' : path), at = join(o.assets, file)
    if (!at.startsWith(o.assets) || !existsSync(at) || !TYPES[extname(at)]) throw new Http(404, 'No such page.')
    res.writeHead(200, { 'content-type': TYPES[extname(at)]!, 'cache-control': extname(at) === '.woff2' ? 'public, max-age=31536000' : 'no-cache' }).end(readFileSync(at))
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      const status = e instanceof Http ? e.status : e instanceof Refusal || e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 500
      const message = e instanceof z.ZodError ? e.issues.map(i => i.message).join('. ') : (e as Error).message
      if (res.headersSent) { res.end(); return }
      if (status === 401 && o.on_phone && req.headers['sec-fetch-dest'] !== 'empty') { res.writeHead(401, { 'content-type': 'text/html; charset=utf-8' }).end(NOT_YET); return }
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ error: message }))
    })
  })
  server.on('close', () => { clearInterval(beat); clearInterval(keep); clearInterval(step) })
  return server
}

export const newer = (a: string, b: string): boolean => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i]! > (y[i] ?? 0) }
export const portTaken = (port: number, host: string): Promise<boolean> => new Promise((done) => {
  const s = createProbe()
  s.once('error', () => done(true)); s.listen(port, host, () => { s.close(() => done(false)) })
})
export const huntAt = (home: string): string => createHash('sha256').update(home).digest('hex').slice(0, 16)
export type Neighbour = 'stepping aside' | 'staying' | 'another hunt' | null
export async function askAside(port: number, token: string | null, home: string): Promise<Neighbour> {
  const at = `http://127.0.0.1:${port}`, quiet = new AbortController(), timer = setTimeout(() => quiet.abort(), 3000)
  try {
    const hello = await (await fetch(`${at}/api/hello`, { signal: quiet.signal })).json() as { app?: string, version?: string, hunt?: string }
    if (hello.app !== 'job-hunter-mcp') return null
    if (hello.hunt && hello.hunt !== huntAt(home)) return 'another hunt'
    if (!hello.version || !newer(VERSION, hello.version)) return 'staying'
    const r = await fetch(`${at}/api/step-aside`, { method: 'POST', signal: quiet.signal, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ version: VERSION, home }) })
    return r.ok ? 'stepping aside' : hello.hunt ? 'staying' : 'another hunt'
  }
  catch { return null }
  finally { clearTimeout(timer) }
}
