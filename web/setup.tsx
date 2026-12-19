import { useEffect, useState } from 'preact/hooks'
import type { DayKey } from '../src/time.ts'
import { act, count, type Rules, type Setup as SetupData, since, type State, useAct, useData } from './lib.ts'
import { Area, Code, Copy, Field, filled, formData, Loading, Pick, Problem } from './ui.tsx'

export const PACKAGE = 'https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter-mcp.tgz'

const AGENTS: [string, (s: SetupData) => [string, string]][] = [
  ['Claude Code', () => ['Run this in a terminal:', `claude mcp add --scope user job-hunter -- npx -y ${PACKAGE}`]],
  ['Codex', () => ['Run this in a terminal:', `codex mcp add job-hunter -- npx -y ${PACKAGE}`]],
  ['Claude Desktop, Cursor and most others', () => ['Add this to the MCP servers in its settings:', JSON.stringify({ mcpServers: { 'job-hunter': { command: 'npx', args: ['-y', PACKAGE] } } }, null, 2)]],
  ['Loom', () => ['Add this to .mcp.json, then restart Loom:', JSON.stringify({ mcpServers: { 'job-hunter': { type: 'stdio', command: 'npx', args: ['-y', PACKAGE], reachesAPerson: [], workspaces: ['default'] } } }, null, 2)]],
  ['Anything that speaks MCP over HTTP', s => ['While this dashboard is running, the address is:', s.mcp]],
]

function Connect({ s }: { s: SetupData }) {
  const [pick, setPick] = useState(0), [how, text] = AGENTS[pick]![1](s)
  return <section id="agent"><h2>Your agent</h2><Pick label="Which one do you use?" value={String(pick)} options={AGENTS.map(([n], i) => [String(i), n])} onChange={e => setPick(Number(e.currentTarget.value))} /><p>{how}</p><Code>{text}</Code><p>Then say: <b>set up my job hunt</b>.</p></section>
}

function Apple({ apple, onDone }: { apple: boolean, onDone: () => void }) {
  const [login, setLogin] = useState<Record<string, string> | null>(null), [found, setFound] = useState<{ url: string, name: string, colour: string | null }[] | null>(null), { run, busy, problem } = useAct()
  if (found && login) return (
    <div class="inset"><h3>Which calendar should interviews go on?</h3><ul class="pick">{found.map(c => <li><button disabled={busy} onClick={() => { void run('caldav_connect', { ...login, apple, calendar: c.url, name: c.name }).then((r) => { if (r) onDone() }) }}>{c.colour && <i style={{ background: c.colour }} />}{c.name}</button></li>)}</ul>{found.length === 0 && <p>That account has no calendars an event can go on.</p>}<Problem>{problem}</Problem></div>
  )
  return (
    <form class="inset" onSubmit={(e) => { const d = filled(formData(e)); void run('caldav_list', { ...d, apple }).then((r) => { if (r) { setLogin(d); setFound(r as NonNullable<typeof found>) } }) }}>
      {apple && <ol><li>Open <a href="https://account.apple.com/account/manage" target="_blank" rel="noreferrer">account.apple.com</a> and sign in.</li><li>Choose App-Specific Passwords, then the plus. Call it Job hunt.</li><li>Paste the password it gives you below.</li></ol>}
      {!apple && <Field label="Server address" name="server" type="url" placeholder="https://caldav.fastmail.com/" required hint="Your calendar provider calls this its CalDAV address." />}
      <Field label={apple ? 'Your Apple account email' : 'User name'} name="user" autocomplete="username" required /><Field label={apple ? 'App-specific password' : 'Password'} name="password" type="password" autocomplete="off" required hint={apple ? 'Looks like abcd-efgh-ijkl-mnop. Your normal Apple password won\'t work, and shouldn\'t go here.' : 'Use an app password if your provider has them.'} />
      <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>{busy ? 'Looking…' : 'Find my calendars'}</button></div>
    </form>
  )
}

function GoogleSetup({ s }: { s: SetupData }) {
  const { run, busy, problem } = useAct(), [change, setChange] = useState(false)
  if (s.google_ready && !change) return <div class="inset"><p>Google asks you to sign in and say yes. Access stays on this computer.</p><div class="row"><a class="button ink" href={`${s.url}/oauth/google/start`}>Sign in with Google</a><button class="plain" onClick={() => setChange(true)}>Change the client</button></div></div>
  return (
    <form class="inset" onSubmit={(e) => { void run('google_client', formData(e)).then((r) => { if (r) setChange(false) }) }}>
      <p>Google makes each copy of an app like this register once. It takes a few minutes and it's free.</p>
      <ol><li>In <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">Google Cloud</a>, make a project.</li><li>Turn on the <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">Google Calendar API</a>.</li><li>Under <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Clients</a>, create one of type Desktop app.</li><li>Under <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Audience</a>, publish the app. Left in testing, Google signs you out every 7 days.</li></ol>
      <Field label="Client ID" name="client_id" required autocomplete="off" /><Field label="Client secret" name="client_secret" type="password" required autocomplete="off" /><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button>{change && <button type="button" class="plain" onClick={() => setChange(false)}>Back</button>}</div>
      <p class="fine">In a hurry? "A link to read" below shows your Google Calendar here in under a minute, without any of this. Interviews won't be written to it, though your agent can do that with its own Google Calendar tool.</p>
    </form>
  )
}

function GoogleWhich() {
  const [list, setList] = useState<{ url: string, name: string }[] | null>(null), { run, problem } = useAct()
  useEffect(() => { void run('google_calendars').then((r) => { if (Array.isArray(r)) setList(r as { url: string, name: string }[]) }) }, [])
  if (!list) return <Problem>{problem}</Problem>
  return list.length > 1 ? <><Pick label="Interviews go on" options={[['', 'Your main calendar'], ...list.filter(c => c.url !== 'primary').map(c => [c.url, c.name] as [string, string])]} onChange={(e) => { const v = e.currentTarget.value, c = list.find(x => x.url === v); void run('google_calendar', c ? c : { url: 'primary', name: 'main' }) }} /><Problem>{problem}</Problem></> : null
}

function CalendarPart({ s, now }: { s: SetupData, now: string }) {
  const c = s.calendar, [way, setWay] = useState<'google' | 'apple' | 'other' | null>(null), { run, busy, problem } = useAct(), feed = useAct(), phrase = new URLSearchParams(location.hash.split('?')[1] ?? '')
  const direct = c.kind === 'google' || c.kind === 'caldav'
  return (
    <section id="calendar">
      <h2>Your calendar</h2>
      <Problem>{phrase.get('problem')}</Problem>
      {direct || c.kind === 'agent' ? <div class="inset on"><p><b>{c.kind === 'agent' ? 'Your agent keeps your calendar in step with its own calendar tool.' : `Connected to ${c.name}.`}</b> {c.synced_at && `Last in step ${since(c.synced_at, now) === 'just now' ? 'just now' : `${since(c.synced_at, now)} ago`}.`} {c.waiting > 0 && `${count(c.waiting, 'meeting')} waiting to go on it.`}</p><Problem>{c.error}</Problem>{c.kind === 'google' && <GoogleWhich />}
        <p class="fine">{direct && 'Move or delete an interview there and it changes here too, within five minutes. Nothing else on your calendar is ever touched.'}</p><div class="row">{direct && <button disabled={busy} onClick={() => { void run('sync') }}>{busy ? 'Checking…' : 'Check now'}</button>}<button class="plain" disabled={busy} onClick={() => { void run('disconnect_calendar') }}>Disconnect</button></div><Problem>{problem}</Problem></div>
        : <><p>Interviews go on it with the link, your notes and a pop-up. Times you're busy never get offered to anyone.</p><div class="ways" role="group" aria-label="Which calendar">{([['google', 'Google'], ['apple', 'Apple'], ['other', 'Another one']] as const).map(([k, n]) => <button aria-pressed={way === k} onClick={() => setWay(way === k ? null : k)}>{n}</button>)}</div>
          {way === 'google' && <GoogleSetup s={s} />}{way === 'apple' && <Apple key="a" apple onDone={() => setWay(null)} />}{way === 'other' && <Apple key="o" apple={false} onDone={() => setWay(null)} />}</>}
      <details><summary>A link to read, for a second calendar or a quick start</summary>
        <p>Paste a calendar's private link (it ends in .ics) and its busy times count too. In Google Calendar it's in Settings, under your calendar's name, as "Secret address in iCal format".</p>
        {s.feeds.length > 0 && <ul class="then">{s.feeds.map(f => <li><span>{f}</span><button class="link" onClick={() => { void feed.run('drop_feed', { name: f }) }}>Remove</button></li>)}</ul>}
        <form onSubmit={(e) => { const t = e.currentTarget as HTMLFormElement; void feed.run('add_feed', formData(e)).then((r) => { if (r) t.reset() }) }}><Field label="Private link" name="url" required autocomplete="off" /><Field label="What to call it" name="name" required placeholder="Family" /><Problem>{feed.problem}</Problem><div class="row"><button disabled={feed.busy}>Add it</button></div></form>
      </details>
      <details><summary>Only want to see interviews in Apple Calendar or Outlook?</summary><p>Subscribe to this link on this computer. It shows your interviews and updates itself, but it can't read your other events.</p><Code>{s.feed}</Code><p><a class="button quiet" href={s.feed.replace(/^http:/, 'webcal:')}>Subscribe</a></p></details>
    </section>
  )
}

const DAYS: [DayKey, string][] = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']]
function WeekHours({ r }: { r: Rules }) {
  const [week, setWeek] = useState(() => DAYS.map(([k, name]) => ({ k, name, on: r.hours[k] !== null, ...(r.hours[k] ?? { from: '10:00', until: '17:00' }) })))
  const put = (k: DayKey, x: Partial<typeof week[number]>) => setWeek(week.map(d => (d.k === k ? { ...d, ...x } : d)))
  const on = week.filter(d => d.on), lead = on[0], uneven = on.some(d => d.from !== lead!.from || d.until !== lead!.until)
  return (
    <div class="week-hours">
      <ul>{week.map(d => (
        <li><label class="daybox"><input type="checkbox" name={`${d.k}_on`} checked={d.on} onChange={e => put(d.k, { on: e.currentTarget.checked })} /><span>{d.name}</span></label>
          {d.on ? <span class="from-to"><input type="time" name={`${d.k}_from`} aria-label={`${d.name}, not before`} value={d.from} onInput={e => put(d.k, { from: e.currentTarget.value })} required /><span>to</span><input type="time" name={`${d.k}_until`} aria-label={`${d.name}, over by`} value={d.until} onInput={e => put(d.k, { until: e.currentTarget.value })} required /></span> : <span class="mute">No interviews</span>}</li>))}</ul>
      {uneven && lead && <button type="button" class="link" onClick={() => setWeek(week.map(d => (d.on ? { ...d, from: lead.from, until: lead.until } : d)))}>Make them all the same as {lead.name}</button>}
    </div>
  )
}
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
function RulesPart({ r }: { r: Rules }) {
  const { run, busy, problem } = useAct(), [done, setDone] = useState(false)
  const save = (e: Event) => {
    const d = formData(e)
    void run('rules', {
      name: d.name, time_zone: d.time_zone, hours: Object.fromEntries(DAYS.map(([k]) => [k, d[`${k}_on`] ? { from: d[`${k}_from`], until: d[`${k}_until`] } : null])), days_off: lines(d.days_off!), start_on: Number(d.start_on), gap_minutes: Number(d.gap_minutes), alerts: (d.alerts ?? '').split(/[^\d]+/).filter(Boolean).map(Number),
      pay_floor: d.pay_floor ? Number(d.pay_floor.replace(/[^\d]/g, '')) : null, hourly_floor: d.hourly_floor ? Number(d.hourly_floor.replace(/[^\d.]/g, '')) : null, per_company: Number(d.per_company), company_days: Number(d.company_days), titles: lines(d.titles!), skip_words: lines(d.skip_words!), places: lines(d.places!), remote: d.remote, never: lines(d.never!), notes: lines(d.notes!),
      agent_applies: d.agent_applies, agent_replies: d.agent_replies, agent_books: d.agent_books,
    }).then((x) => { if (x) { setDone(true); setTimeout(() => setDone(false), 2500) } })
  }
  const may = (name: 'agent_applies' | 'agent_replies' | 'agent_books', label: string) => <Pick label={label} name={name} value={r[name]} options={[['asks', 'Ask me each time'], ['itself', 'Go ahead on its own'], ...(name === 'agent_applies' ? [['never', 'I send them myself']] as [string, string][] : [])]} />
  return (
    <section id="rules"><h2>Your rules</h2><p>Duplicates, the limit per company, the never list, interview hours and double bookings are checked by this program, not left to your agent's memory.</p>
      <form onSubmit={save} key={JSON.stringify(r)}>
        <fieldset><legend>What your agent may do</legend><div class="pair three">{may('agent_applies', 'Send applications')}{may('agent_replies', 'Answer people')}{may('agent_books', 'Book interviews')}</div></fieldset>
        <fieldset><legend>What you want</legend><div class="pair"><Area label="Titles, best first" name="titles" defaultValue={r.titles.join('\n')} rows={5} hint="One on each line" /><Area label="Skip titles with these words" name="skip_words" defaultValue={r.skip_words.join('\n')} rows={5} hint="One on each line" /></div>
          <div class="pair"><Area label="Where you can work" name="places" defaultValue={r.places.join('\n')} rows={3} hint="As postings write it: United States, Chicago. Empty means anywhere" /><Area label="Never apply to" name="never" defaultValue={r.never.join('\n')} rows={3} hint="Company names, one on each line" /></div>
          <div class="pair three"><Pick label="Remote" name="remote" value={r.remote} options={[['any', 'Doesn\'t matter'], ['prefer', 'Remote first'], ['only', 'Remote only']]} /><Field label="Lowest yearly pay" name="pay_floor" inputMode="numeric" defaultValue={r.pay_floor === null ? '' : String(r.pay_floor)} hint="Empty means no floor" /><Field label="Lowest hourly pay" name="hourly_floor" inputMode="decimal" defaultValue={r.hourly_floor === null ? '' : String(r.hourly_floor)} hint="For jobs paid by the hour" /></div>
          <div class="pair"><Field label="Most applications to one company" name="per_company" type="number" min={1} max={50} defaultValue={String(r.per_company)} /><Field label="Within this many days" name="company_days" type="number" min={1} max={3650} defaultValue={String(r.company_days)} /></div></fieldset>
        <fieldset><legend>When you can talk</legend><WeekHours r={r} />
          <Area label="Days off" name="days_off" defaultValue={r.days_off.join('\n')} rows={2} hint="Dates like 2026-12-25, one on each line. You can also press Day off on the calendar" />
          <div class="pair"><Pick label="Start on" name="start_on" value={String(r.start_on)} options={[['60', 'The hour'], ['30', 'The hour or half hour'], ['15', 'Any quarter hour']]} /><Field label="Minutes free around each" name="gap_minutes" type="number" min={0} max={240} defaultValue={String(r.gap_minutes)} /></div>
          <div class="pair"><Field label="Pop-ups, minutes before" name="alerts" defaultValue={r.alerts.join(', ')} /><Field label="Time zone" name="time_zone" defaultValue={r.time_zone} required /></div></fieldset>
        <fieldset><legend>Anything else</legend><Field label="Your first name" name="name" defaultValue={r.name} /><Area label="Things your agent should remember" name="notes" defaultValue={r.notes.join('\n')} rows={4} hint="One on each line" /></fieldset>
        <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save your rules</button>{done && <span role="status">Saved</span>}</div>
      </form></section>
  )
}

function BoardsPart({ s }: { s: SetupData }) {
  const { run, busy, problem } = useAct(), [said, setSaid] = useState<{ added: string[] | number, by_hand?: string[], missing?: string[] } | null>(null)
  const broken = s.boards.filter(b => b.error)
  return (
    <section id="boards"><h2>Companies to watch</h2><p>{s.boards.length === 0 ? 'Your agent looks for openings at these companies. It can add more as you talk.' : `${count(s.boards.length, 'company', 'companies')}, read straight from their own job pages.`}</p>
      <form onSubmit={(e) => { const t = e.currentTarget as HTMLFormElement; void run('add_boards', { names: lines(formData(e).names!) }).then((r) => { if (r) { setSaid(r as { added: string[], by_hand: string[], missing: string[] }); t.reset() } }) }}><Area label="Add companies" name="names" required rows={3} hint="One on each line. A name is enough for many startups. For a hospital, insurer, school or any big employer, put the name and its careers page: Mercy Hospital https://..." /><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>{busy ? 'Looking…' : 'Add them'}</button>{s.boards.length < s.starter && <button type="button" disabled={busy} onClick={() => { void run('starter_boards').then((r) => { if (r) setSaid(r as { added: number }) }) }}>Start with {s.starter} tech companies</button>}</div></form>
      {said && <div role="status">{typeof said.added === 'number' ? <p>{count(said.added, 'company', 'companies')} added.</p> : <>{said.added.length > 0 && <p>Added {said.added.join(', ')}.</p>}{said.by_hand && said.by_hand.length > 0 && <p>Programs can't read {said.by_hand.map(x => x.split(', http')[0]).join(', ')}. {said.by_hand.length === 1 ? 'It comes' : 'They come'} up on Today every three days for a look by hand.</p>}{said.missing && said.missing.length > 0 && <p>Not found: {said.missing.join(' ')}</p>}</>}</div>}
      {s.boards.length > 0 && <details><summary>See them all{broken.length > 0 && ` (${count(broken.length, 'isn\'t', 'aren\'t')} answering)`}</summary><ul class="then">{s.boards.map(b => <li><span>{b.company ?? b.board} <span class="mute">{b.error ?? (b.jobs_seen === null ? 'not read yet' : count(b.jobs_seen, 'open job'))}</span></span><button class="link" onClick={() => { void run('drop_board', { ats: b.ats, board: b.board }) }}>Remove</button></li>)}</ul></details>}
      {s.pages.length > 0 && <details><summary>Looked at by hand ({s.pages.length})</summary><ul class="then">{s.pages.map(p => <li><a href={p.url} target="_blank" rel="noreferrer">{p.company}</a><button class="link" onClick={() => { void run('drop_page', { id: p.id }) }}>Remove</button></li>)}</ul></details>}
    </section>
  )
}

function DataPart({ s }: { s: SetupData }) {
  const [said, setSaid] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null)
  const bring = async (f: File | undefined) => {
    if (!f) return
    setSaid('Reading it…'); setProblem(null)
    try { const r = await act<{ made: number, already: number, skipped: string[] }>('import', { text: await f.text() }); setSaid(`${count(r.made, 'job')} brought in.${r.already ? ` ${r.already.toLocaleString()} were already here.` : ''}${r.skipped.length ? ` Left out: ${r.skipped.slice(0, 5).join('; ')}${r.skipped.length > 5 ? `, and ${r.skipped.length - 5} more` : ''}.` : ''}`) }
    catch (e) { setSaid(null); setProblem((e as Error).message) }
  }
  return (
    <section id="data"><h2>Your data</h2><p>It's all on this computer{s.home && <>, in <code>{s.home}</code></>}. There's no account, and nothing is sent to us.</p>
      <label class="file"><span class="button">Bring in a file</span><input type="file" accept=".csv,.tsv,.md,.json,.txt" onChange={(e) => { void bring(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} /></label>
      <p class="fine">A spreadsheet saved as CSV, an export from another tracker, or applications.md from career-ops. It needs a column for the company and one for the role.</p>
      {said && <p role="status">{said}</p>}<Problem>{problem}</Problem>
      <p>Take it with you: <a href="/api/export.csv">as a spreadsheet</a> or <a href="/api/export.json">all of it, as JSON</a>.</p>
    </section>
  )
}

export function Setup({ s, part }: { s: State, part: string | null }) {
  const { data, error } = useData<SetupData>('/api/setup'), ready = data !== null
  useEffect(() => { if (part && ready) document.getElementById(part)?.scrollIntoView() }, [part, ready])
  return <main class="setup"><h1>Setup</h1><Problem>{error}</Problem>{!data ? !error && <Loading /> : <><Connect s={data} /><CalendarPart s={data} now={s.now} /><RulesPart r={s.rules} /><BoardsPart s={data} /><DataPart s={data} /></>}</main>
}
export { Copy }
