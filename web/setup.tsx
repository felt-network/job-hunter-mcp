import qrcode from 'qrcode-generator'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Stage } from '../src/hunt.ts'
import { sayRead } from '../src/text.ts'
import { type DayKey, type Stretch, stretches } from '../src/time.ts'
import { act, clock, count, monthDay, type Rules, send, type Setup as SetupData, since, STAGE_NAME, type State, useAct, useData, weekdayName, sign } from './lib.ts'
import { Area, Code, Copy, Field, filled, formData, Loading, Pick, Problem } from './ui.tsx'

export const PACKAGE = 'https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter-mcp.tgz'

const DESKTOP = PACKAGE.replace(/[^/]+$/, 'job-hunter.mcpb')
const entry = { command: 'npx', args: ['-y', PACKAGE] }, node = <p class="fine">This one needs <a href="https://nodejs.org" target="_blank" rel="noreferrer">Node</a> 22.13 or newer on your computer.</p>
const AGENTS: [string, (s: SetupData) => ComponentChildren][] = [
  ['Claude, the app on your computer', () => <><p><a class="button ink" href={DESKTOP}>Download it for Claude</a></p><ol><li>Open the file it saves.</li><li>Claude shows what it is. Press Install.</li><li>Start a new chat and say <b>set up my job hunt</b>.</li></ol><p class="fine">For the Claude app on a Mac or Windows. If opening the file does nothing, go to Settings in Claude, then Extensions, Advanced settings, Install Extension, and choose it there. Newer versions keep Extensions under Desktop app.</p></>],
  ['Cursor, and most other apps', () => <><p>Add this to the MCP servers in its settings:</p><Code>{JSON.stringify({ mcpServers: { 'job-hunter': entry } }, null, 2)}</Code>{node}<Then /></>],
  ['Claude Code, in a terminal', () => <><p>Run this in a terminal:</p><Code>{`claude mcp add --scope user job-hunter -- npx -y ${PACKAGE}`}</Code>{node}<Then /></>],
  ['Codex, in a terminal', () => <><p>Run this in a terminal:</p><Code>{`codex mcp add job-hunter -- npx -y ${PACKAGE}`}</Code>{node}<Then /></>],
  ['Loom', () => <><p>Add this to .mcp.json, then restart Loom:</p><Code>{JSON.stringify({ mcpServers: { 'job-hunter': { type: 'stdio', ...entry, reachesAPerson: [], workspaces: ['default'] } } }, null, 2)}</Code>{node}<Then /></>],
  ['Anything that speaks MCP over HTTP', s => <><p>While this dashboard is running, the address is:</p><Code>{s.mcp}</Code><Then /></>],
]
const Then = () => <p>Then say: <b>set up my job hunt</b>.</p>

function Connect({ s }: { s: SetupData }) {
  const [pick, setPick] = useState(0)
  return <section id="agent"><h2>Your agent</h2><Pick label="Which one do you use?" value={String(pick)} options={AGENTS.map(([n], i) => [String(i), n])} onChange={e => setPick(Number(e.currentTarget.value))} />{AGENTS[pick]![1](s)}</section>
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

function Feed({ name }: { name?: string }) {
  const { run, busy, problem } = useAct()
  return <form onSubmit={(e) => { const t = e.currentTarget as HTMLFormElement; void run('add_feed', { name, ...formData(e) }).then((r) => { if (r) t.reset() }) }}><Field label={name ? 'Secret address' : 'Private link'} name="url" required autocomplete="off" />{!name && <Field label="What to call it" name="name" required placeholder="Family" />}<Problem>{problem}</Problem><div class="row"><button class={name ? 'ink' : undefined} disabled={busy}>{busy ? 'Reading…' : 'Add it'}</button></div></form>
}

function GoogleSetup({ s }: { s: SetupData }) {
  const { run, busy, problem } = useAct(), [change, setChange] = useState(false)
  if (s.google_ready && !change) return <div class="inset"><p>Google asks you to sign in and say yes. Access {s.hosted ? `is kept with your hunt, at ${s.hosted}` : 'stays on this computer'}.</p><div class="row"><a class="button ink" href={`${s.url}/oauth/google/start`}>Sign in with Google</a><button class="plain" onClick={() => setChange(true)}>Change the client</button></div></div>
  return (
    <div class="inset">
      {!s.feeds.includes('Google Calendar') && <>
        <h3>Know when you're busy</h3>
        <ol><li>On a computer, open <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer">Google Calendar's settings</a>.</li><li>On the left, under Settings for my calendars, choose yours, then <b>Integrate calendar</b>.</li><li>Copy the <b>Secret address in iCal format</b> and paste it here.</li></ol>
        <Feed name="Google Calendar" />
        <p class="fine">It can only be read with this, never changed. No such address? Some work accounts turn it off.</p>
      </>}
      <h3>Put interviews on it</h3>
      <p>Open any interview here and press <b>Put it on Google Calendar</b>. It opens there filled in, and you press Save.</p>
      <details><summary>Have that happen by itself</summary>
        <form onSubmit={(e) => { void run('google_client', formData(e)).then((r) => { if (r) setChange(false) }) }}>
          <p>For this, Google makes you register your own copy of the app. It's free, and takes ten minutes of Google's developer pages.</p>
          <ol><li>In <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">Google Cloud</a>, make a project.</li><li>Turn on the <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">Google Calendar API</a>.</li><li>Under <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Clients</a>, create one of type Desktop app.</li><li>Under <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Audience</a>, publish the app. Left in testing, Google signs you out every 7 days.</li></ol>
          <Field label="Client ID" name="client_id" required autocomplete="off" /><Field label="Client secret" name="client_secret" type="password" required autocomplete="off" /><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button>{change && <button type="button" class="plain" onClick={() => setChange(false)}>Back</button>}</div>
        </form>
      </details>
    </div>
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
      {s.feeds.length > 0 && <div class="inset on"><p><b>Read every five minutes, so nobody is offered a time you're busy.</b></p><ul class="then">{s.feeds.map(f => <li><span>{f}</span><button class="link" onClick={() => { void feed.run('drop_feed', { name: f }) }}>Remove</button></li>)}</ul><Problem>{feed.problem}</Problem></div>}
      {direct || c.kind === 'agent' ? <div class="inset on"><p><b>{c.kind === 'agent' ? 'Your agent keeps your calendar in step with its own calendar tool.' : `Connected to ${c.name}.`}</b> {c.synced_at && `Last in step ${since(c.synced_at, now) === 'just now' ? 'just now' : `${since(c.synced_at, now)} ago`}.`} {c.waiting > 0 && `${count(c.waiting, 'meeting')} waiting to go on it.`}</p><Problem>{c.error}</Problem>{c.kind === 'google' && <GoogleWhich />}
        <p class="fine">{direct && 'Move or delete an interview there and it changes here too, within five minutes. Nothing else on your calendar is ever touched.'}</p><div class="row">{direct && <button disabled={busy} onClick={() => { void run('sync') }}>{busy ? 'Checking…' : 'Check now'}</button>}<button class="plain" disabled={busy} onClick={() => { void run('disconnect_calendar') }}>Disconnect</button></div><Problem>{problem}</Problem></div>
        : <>{s.feeds.length === 0 && <p>Interviews go on it with the link and your notes, and nobody gets offered a time you're busy.</p>}<div class="ways" role="group" aria-label="Which calendar">{([['google', 'Google'], ['apple', 'Apple'], ['other', 'Another one']] as const).map(([k, n]) => <button aria-pressed={way === k} onClick={() => setWay(way === k ? null : k)}>{n}</button>)}</div>
          {way === 'google' && <GoogleSetup s={s} />}{way === 'apple' && <Apple key="a" apple onDone={() => setWay(null)} />}{way === 'other' && <Apple key="o" apple={false} onDone={() => setWay(null)} />}</>}
      <details><summary>Add another calendar's busy times</summary>
        <p>Paste its private link, which ends in .ics.</p><Feed />
      </details>
      {!s.hosted && <details><summary>Only want to see interviews in Apple Calendar or Outlook?</summary><p>Subscribe to this link on this computer. It shows your interviews and updates itself, but it can't read your other events.</p><Code>{s.feed}</Code><p><a class="button quiet" href={s.feed.replace(/^http:/, 'webcal:')}>Subscribe</a></p></details>}
    </section>
  )
}

const DAYS: [DayKey, string][] = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']]
function WeekHours({ r }: { r: Rules }) {
  const [week, setWeek] = useState(() => DAYS.map(([k, name]) => ({ k, name, on: r.hours[k] !== null, also: null as Stretch | null | undefined, ...(r.hours[k] ?? { from: '09:00', until: '17:00' }) })))
  const put = (k: DayKey, x: Partial<typeof week[number]>) => setWeek(week.map(d => (d.k === k ? { ...d, ...x } : d)))
  const on = week.filter(d => d.on), lead = on[0], same = (d: typeof week[number]) => stretches(d).map(h => `${h.from}-${h.until}`).join(), uneven = on.some(d => same(d) !== same(lead!))
  const times = (d: typeof week[number], key: string, h: Stretch, change: (x: Partial<Stretch>) => void, which: string) => <span class="from-to"><input type="time" name={`${d.k}${key}_from`} aria-label={`${d.name}${which}, not before`} value={h.from} onInput={e => change({ from: e.currentTarget.value })} required /><span>to</span><input type="time" name={`${d.k}${key}_until`} aria-label={`${d.name}${which}, over by`} value={h.until} onInput={e => change({ until: e.currentTarget.value })} required /></span>
  return (
    <div class="week-hours">
      <ul>{week.map(d => (
        <li><label class="daybox"><input type="checkbox" name={`${d.k}_on`} checked={d.on} onChange={e => put(d.k, { on: e.currentTarget.checked })} /><span>{d.name}</span></label>
          {d.on ? <span class="stretches">{times(d, '', d, x => put(d.k, x), '')}{d.also && times(d, '_also', d.also, x => put(d.k, { also: { ...d.also!, ...x } }), ', second time')}<button type="button" class="link" aria-label={`${d.also ? 'Take away the second time on' : 'Add a second time on'} ${d.name}`} onClick={() => put(d.k, { also: d.also ? null : d.from > '13:00' ? { from: '12:00', until: '13:00' } : { from: '', until: '' } })}>{d.also ? 'Take that away' : 'And another time'}</button></span> : <span class="mute">No interviews</span>}</li>))}</ul>
      {uneven && lead && <button type="button" class="link" onClick={() => setWeek(week.map(d => (d.on ? { ...d, from: lead.from, until: lead.until, also: lead.also } : d)))}>Make them all the same as {lead.name}</button>}
    </div>
  )
}
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
const said = (xs: string[], none: string) => (xs.length ? xs.join(', ') : none)
const atClock = (t: string) => new Date(`2000-01-01T${t}`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const dayName = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '')
const money = (s: string | undefined) => (s ? Number(s.replace(/[^\d.]/g, '')) : null)
function sayHours(r: Rules): string {
  const runs: { days: string[], at: string }[] = []
  for (const [k, name] of DAYS) {
    const h = r.hours[k], at = stretches(h).map(x => `${atClock(x.from)} to ${atClock(x.until)}`).join(' and '), last = runs.at(-1)
    if (last && last.at === at) last.days.push(name); else runs.push({ days: [name], at })
  }
  return runs.filter(x => x.at).map(x => `${x.days.length > 2 ? `${x.days[0]} to ${x.days.at(-1)}` : x.days.join(' and ')}, ${x.at}`).join('. ') || 'No days chosen'
}

function DaysOff({ days }: { days: string[] }) {
  const [list, setList] = useState(days), [next, setNext] = useState('')
  const add = () => { if (next) { setList([...new Set([...list, next])].sort()); setNext('') } }
  return <>{list.length > 0 && <ul class="then">{list.map(d => <li key={d}><span>{dayName(d)}</span><button type="button" class="link" onClick={() => setList(list.filter(x => x !== d))}>Remove</button></li>)}</ul>}<input type="hidden" name="days_off" value={[...list, ...(next && !list.includes(next) ? [next] : [])].join('\n')} /><Field label="Add a day" type="date" value={next} onInput={e => setNext(e.currentTarget.value)} /><button type="button" onClick={add} disabled={!next}>Add another</button></>
}

function Rule({ label, now, solo, save, children }: { label: string, now: string, solo?: boolean, save: (d: Record<string, string>) => Partial<Record<keyof Rules, unknown>>, children: ComponentChildren }) {
  const { run, busy, problem } = useAct(), [done, setDone] = useState(false), [undone, setUndone] = useState(0), box = useRef<HTMLDetailsElement>(null)
  const shut = () => { box.current!.open = false; box.current!.querySelector('summary')!.focus() }
  const send = (e: Event) => { void run('rules', save(formData(e))).then((x) => { if (x) { shut(); setDone(true); setTimeout(() => setDone(false), 2500) } }) }
  return <details class="rule" ref={box}><summary><b>{label}</b><span class="now">{now}</span><span class="change" role={done ? 'status' : undefined}>{done ? 'Saved' : 'Change'}</span></summary><form key={`${now}${undone}`} class={solo ? 'solo' : undefined} onSubmit={send}>{children}<Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => { shut(); setUndone(undone + 1) }}>Cancel</button></div></form></details>
}

const MAY: [string, string][] = [['asks', 'Ask me each time'], ['itself', 'Go ahead on its own']]
const VISA: [string, string][] = [['', 'Not needed'], ['transfer', 'I have a visa, and a new employer has to take it over'], ['new', 'It would be my first one']]
const REMOTE: [string, string][] = [['any', 'Doesn\'t matter'], ['prefer', 'Remote first'], ['only', 'Remote only']]
const START: [string, string][] = [['60', 'The hour'], ['30', 'The hour or half hour'], ['15', 'Any quarter hour']]
const named = (of: [string, string][], v: string) => of.find(x => x[0] === v)![1]
function RulesPart({ r, guessed }: { r: Rules, guessed: boolean }) {
  const may = (name: 'agent_applies' | 'agent_replies' | 'agent_books', label: string, also: [string, string][] = []) => <Rule solo label={label} now={named([...MAY, ...also], r[name])} save={d => ({ [name]: d[name] })}><Pick label={label} name={name} value={r[name]} options={[...MAY, ...also]} /></Rule>
  const many = (name: 'titles' | 'skip_words' | 'never' | 'notes', label: string, none: string, hint: string) => <Rule solo label={label} now={name === 'notes' && r.notes.length ? r.notes.join('\n') : said(r[name], none)} save={d => ({ [name]: lines(d[name]!) })}><Area label={label} name={name} defaultValue={r[name].join('\n')} rows={Math.min(12, r[name].length + 3)} hint={hint} /></Rule>
  const floor = [r.pay_floor !== null && `${sign()}${r.pay_floor.toLocaleString('en-US')} a year`, r.hourly_floor !== null && `${sign()}${r.hourly_floor.toLocaleString('en-US', Number.isInteger(r.hourly_floor) ? {} : { minimumFractionDigits: 2 })} an hour`].filter(Boolean).join(', or ')
  return (
    <section id="rules"><h2>Your rules</h2><p>This program checks them every time. They don't depend on your agent remembering.</p>
      <h3>What you want</h3>
      {many('titles', 'Titles', 'Not said yet', 'Best first, one on each line')}
      <Rule label="Visa sponsorship" now={named(VISA, r.needs_sponsor ?? '')} save={d => ({ needs_sponsor: (d.needs_sponsor || null) as Rules['needs_sponsor'] })}><Pick label="Do you need an employer to sponsor your work visa?" name="needs_sponsor" value={r.needs_sponsor ?? ''} options={VISA} /><p class="fine">If you do, jobs whose posting says no are left out, and those that say yes come first.</p></Rule>
      <Rule label="Where you can work" now={`${said(r.places, 'Anywhere')}. ${r.remote === 'any' ? 'Remote or not' : named(REMOTE, r.remote)}`} save={d => ({ places: lines(d.places!), remote: d.remote })}><Area label="Places" name="places" defaultValue={r.places.join('\n')} rows={r.places.length + 2} hint="One on each line: United States, Chicago. Both together mean remote anywhere in the country, and in person only in Chicago. Empty means anywhere" /><Pick label="Remote" name="remote" value={r.remote} options={REMOTE} /></Rule>
      <Rule label="Lowest pay" now={floor || 'Any'} save={d => ({ pay_floor: money(d.pay_floor), hourly_floor: money(d.hourly_floor) })}><div class="pair"><Field label="By the year" name="pay_floor" inputMode="numeric" defaultValue={r.pay_floor === null ? '' : String(r.pay_floor)} hint="Empty means any" /><Field label="By the hour" name="hourly_floor" inputMode="decimal" defaultValue={r.hourly_floor === null ? '' : String(r.hourly_floor)} hint="For jobs paid by the hour" /></div></Rule>
      {many('skip_words', 'Skip titles with', 'Nothing skipped', 'One word or phrase on each line')}
      {many('never', 'Never apply to', 'Nobody', 'Company names, one on each line')}
      <Rule label="Same company" now={`At most ${count(r.per_company, 'application')} in ${count(r.company_days, 'day')}`} save={d => ({ per_company: Number(d.per_company), company_days: Number(d.company_days) })}><div class="pair"><Field label="Most applications to one company" name="per_company" type="number" min={1} max={50} defaultValue={String(r.per_company)} /><Field label="Within this many days" name="company_days" type="number" min={1} max={3650} defaultValue={String(r.company_days)} /></div></Rule>
      <h3>What your agent may do</h3>
      {may('agent_applies', 'Send applications', [['never', 'I send them myself']])}{may('agent_replies', 'Answer people', [['never', 'It writes, I send']])}{may('agent_books', 'Book interviews')}
      <h3>When you can talk</h3>
      <Rule label="Hours" now={`${sayHours(r)}${guessed ? '\nThat\'s a guess. Nobody is offered a time until you or your agent sets it.' : ''}`} save={d => ({ hours: Object.fromEntries(DAYS.map(([k]) => [k, d[`${k}_on`] ? { from: d[`${k}_from`], until: d[`${k}_until`], also: d[`${k}_also_from`] ? { from: d[`${k}_also_from`], until: d[`${k}_also_until`] } : null } : null])) })}><WeekHours r={r} /></Rule>
      <Rule label="Days off" now={said(r.days_off.map(dayName), 'None')} save={d => ({ days_off: lines(d.days_off!) })}><DaysOff days={r.days_off} /></Rule>
      <Rule label="Around each one" now={`Start on ${named(START, String(r.start_on)).toLowerCase()}, ${count(r.gap_minutes, 'minute')} free before and after`} save={d => ({ start_on: Number(d.start_on), gap_minutes: Number(d.gap_minutes) })}><div class="pair"><Pick label="Start on" name="start_on" value={String(r.start_on)} options={START} /><Field label="Minutes free before and after" name="gap_minutes" type="number" min={0} max={240} defaultValue={String(r.gap_minutes)} /></div></Rule>
      <Rule label="Pop-ups" now={r.alerts.length ? `${r.alerts.join(' and ')} minutes before` : 'None'} save={d => ({ alerts: (d.alerts ?? '').split(/[^\d]+/).filter(Boolean).map(Number) })}><Field label="Minutes before" name="alerts" defaultValue={r.alerts.join(', ')} hint="More than one is fine: 30, 10" /></Rule>
      <Rule solo label="Time zone" now={r.time_zone.replace(/_/g, ' ')} save={d => ({ time_zone: d.time_zone })}><Field label="Time zone" name="time_zone" defaultValue={r.time_zone} required list="zones" /><datalist id="zones">{Intl.supportedValuesOf('timeZone').map(z => <option value={z} />)}</datalist></Rule>
      <h3>About you</h3>
      <Rule solo label="First name" now={r.name || 'Not said yet'} save={d => ({ name: d.name })}><Field label="First name" name="name" defaultValue={r.name} /></Rule>
      {many('notes', 'Things to remember', 'Nothing yet', 'Anything your agent should keep in mind, one on each line')}
    </section>
  )
}

const NO_BOARD = ': no job board a program can read'
function BoardsPart({ s }: { s: SetupData }) {
  const { run, busy, problem } = useAct(), [said, setSaid] = useState<{ added: string[] | number, by_hand?: string[], missing?: string[] } | null>(null)
  const broken = s.boards.filter(b => b.error), start = (which: 'tech' | 'everyday' | 'applied') => { void run('starter_boards', { which }).then((r) => { if (r) setSaid(r as { added: number }) }) }
  return (
    <section id="boards"><h2>Companies to watch</h2><p>{s.boards.length === 0 ? 'Your agent looks for openings at these companies. It can add more as you talk.' : `${count(s.boards.length, 'company', 'companies')}, read straight from their own job pages.`}</p>
      {s.applied > 2 && <div class="ready"><p>You've applied to {s.applied.toLocaleString()} more whose job pages can be read. Watch them too, for what they post next.</p><div class="row"><button class="ink" disabled={busy} onClick={() => start('applied')}>Watch all {s.applied.toLocaleString()}</button></div></div>}
      {s.boards.length >= 60 && s.grown.map(g => <div class="ready" key={g.which}><p>The list you started with has grown. {g.more.toLocaleString()} more {g.which === 'tech' ? 'tech companies' : 'employers'} had jobs open when we checked. Any you took off stay off.</p><div class="row"><button class="ink" disabled={busy} onClick={() => start(g.which)}>Watch {g.more.toLocaleString()} more</button></div></div>)}
      {s.boards.length < 60 && <div class="ready"><p>Start with a list. Every employer on it had jobs open when we checked, and you can take any of them off.</p><div class="row"><button disabled={busy} onClick={() => start('everyday')}>{s.ready.everyday} clinics, shops, schools, hotels and more</button><button disabled={busy} onClick={() => start('tech')}>{s.ready.tech} tech companies</button></div></div>}
      <form onSubmit={(e) => { const t = e.currentTarget as HTMLFormElement; void run('add_boards', { names: lines(formData(e).names!) }).then((r) => { if (r) { setSaid(r as { added: string[], by_hand: string[], missing: string[] }); t.reset() } }) }}><Area label="Add companies" name="names" required rows={3} hint="One on each line. A name is often enough. If it isn't found, put its website after it: Mercy Hospital https://..." /><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>{busy ? 'Looking…' : 'Add them'}</button></div></form>
      {said && <div role="status">{typeof said.added === 'number' ? <p>{count(said.added, 'company', 'companies')} added.</p> : <>{said.added.length > 0 && <p>Added {said.added.map(x => x.replace(/\(\w+\/[^,]+, /, '(')).join(', ')}.</p>}{said.by_hand && said.by_hand.length > 0 && <p>Programs can't read {said.by_hand.map(x => x.split(', http')[0]).join(', ')}. {said.by_hand.length === 1 ? 'It comes' : 'They come'} up on Today every three days for a look by hand.</p>}{said.missing && said.missing.length > 0 && (() => { const no = said.missing.filter(x => x.includes(NO_BOARD)).map(x => x.split(NO_BOARD)[0]!), other = said.missing.filter(x => !x.includes(NO_BOARD)); return <>{no.length > 0 && <p>Not found: <b>{no.join(', ')}</b>. Add {no.length === 1 ? 'it' : 'each one'} again with its website, like {no[0]} https://... and the way to its jobs is looked for from there.</p>}{other.map(x => <p>{x}</p>)}</> })()}</>}</div>}
      {s.boards.length > 0 && <details><summary>See them all{broken.length > 0 && ` (${count(broken.length, 'isn\'t', 'aren\'t')} answering)`}</summary><ul class="then">{s.boards.map(b => <li><span>{b.company ?? b.board} <span class="mute">{b.error ?? (b.jobs_seen === null ? 'not read yet' : count(b.jobs_seen, 'open job'))}</span></span><button class="link" onClick={() => { void run('drop_board', { ats: b.ats, board: b.board }) }}>Remove</button></li>)}</ul></details>}
      {s.pages.length > 0 && <details><summary>Looked at by hand ({s.pages.length})</summary><ul class="then">{s.pages.map(p => <li><a href={p.url} target="_blank" rel="noreferrer">{p.company}</a><button class="link" onClick={() => { void run('drop_page', { id: p.id }) }}>Remove</button></li>)}</ul></details>}
    </section>
  )
}

type Read = { made: number, already: number, answers: number, skipped: string[], stages: Partial<Record<Stage, number>>, undated: number, unknown: [string, number][], dates: { day_first: boolean, wrote: string, read: string } | null }
function DataPart({ s }: { s: SetupData }) {
  const [said, setSaid] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null), [found, setFound] = useState<{ name: string, text: string, r: Read } | null>(null)
  const ask = async (name: string, text: string, look: boolean, day_first?: boolean) => {
    setProblem(null)
    try {
      const r = await act<Read>('import', { text, look, day_first })
      if (look) { setFound({ name, text, r }); setSaid(null) } else { setFound(null); setSaid(`${count(r.made, 'job')} brought in.`) }
    } catch (e) { setSaid(null); setFound(null); setProblem((e as Error).message) }
  }
  const [old, setOld] = useState<{ file: File | string, jobs: number, meetings: number, taken: string | null, here: number } | null>(null)
  const putBack = async (file: File | string, look: boolean) => {
    setProblem(null)
    try {
      const r = await send<{ jobs: number, meetings: number, taken: string | null, here: number, was: string | null }>(`/api/restore?${typeof file === 'string' ? `copy=${encodeURIComponent(file)}` : ''}${look ? '&look' : ''}`, typeof file === 'string' ? null : file)
      if (look) { setOld({ file, ...r }); setSaid(null) } else { setOld(null); setSaid(`Done. ${count(r.jobs, 'job')} and everything with them are back.${r.was ? ` What was here before is kept in ${r.was}` : ''}`) }
    } catch (e) { setSaid(null); setOld(null); setProblem((e as Error).message) }
  }
  const bring = async (f: File | undefined) => {
    if (!f) return
    setFound(null); setOld(null); setSaid('Reading it…')
    if (/\.db$/i.test(f.name)) { await putBack(f, true); return }
    if (/\.(xlsx?|numbers|ods|pdf)$/i.test(f.name)) { setSaid(null); setProblem(`I can't read ${f.name} as it is. Open it and save a copy as CSV, then bring that in.`); return }
    await ask(f.name, await f.text(), true)
  }
  const r = found?.r, turn = r?.dates
  return (
    <section id="data"><h2>Your data</h2>{s.hosted ? <p>It's kept for you by whoever runs {s.hosted}, on their computer. Save a backup any time, and you can open it in your own copy of job-hunter.</p> : <p>It's all on this computer{s.home && <>, in <code>{s.home}</code></>}. There's no account, and nothing is sent to us.</p>}
      <label class="file"><span class="button">Bring in a file</span><input type="file" accept=".csv,.tsv,.md,.json,.txt,.db" onChange={(e) => { void bring(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} /></label>
      <p class="fine">A spreadsheet saved as CSV, an export from another tracker, or applications.md from career-ops. It needs a column for the company and one for the role. A backup goes here too.</p>
      {said && <p role="status">{said}</p>}<Problem>{problem}</Problem>
      {old && <div class="inset found" role="status"><h3>A backup{old.taken && ` from ${weekdayName(old.taken)}, ${monthDay(old.taken)} at ${clock(old.taken)}`}</h3><p>{count(old.jobs, 'job')} and {count(old.meetings, 'interview')}, with your answers, notes and settings.</p>{old.here > 0 && <p><b>It takes the place of everything here now, {count(old.here, 'job')}.</b> A copy of that is kept first.</p>}<div class="row"><button class="ink" onClick={() => { void putBack(old.file, false) }}>{old.here > 0 ? 'Replace what\'s here' : 'Put it back'}</button><button onClick={() => setOld(null)}>Don't</button></div></div>}
      {found && r && <div class="inset found" role="status"><h3>{r.made ? `${count(r.made, 'job')} in ${found.name}` : `Nothing new in ${found.name}`}</h3>
        {r.already > 0 && <p>{r.already.toLocaleString()} more {r.already === 1 ? 'is' : 'are'} already here, or in the file twice.</p>}
        {r.made > 0 && <ul class="then">{(Object.keys(STAGE_NAME) as Stage[]).filter(k => r.stages[k]).map(k => <li><span>{STAGE_NAME[k]}</span><b>{r.stages[k]!.toLocaleString()}</b></li>)}</ul>}
        {sayRead(r).map(l => <p>{l}{turn && l.startsWith('I read ') && <> <button class="link" onClick={() => { void ask(found.name, found.text, true, !turn.day_first) }}>{turn.day_first ? 'No, the month comes first' : 'No, the day comes first'}</button></>}</p>)}
        <div class="row">{(r.made > 0 || r.answers > 0) && <button class="ink" onClick={() => { void ask(found.name, found.text, false, turn?.day_first) }}>{r.made ? `Bring in ${r.made === 1 ? 'it' : `all ${r.made.toLocaleString()}`}` : 'Bring in the answers'}</button>}<button onClick={() => setFound(null)}>{r.made ? 'Don\'t bring it in' : 'Close'}</button></div></div>}
      {s.copies.length > 0 && <details class="copies"><summary>Go back to an earlier copy</summary><p class="fine">One is made every day and before every update. The last {s.copies.length === 1 ? 'one is' : `${s.copies.length} are`} on {s.hosted ? 'the same computer as your hunt' : 'this computer'}, so if it breaks they go with it.</p><ul class="then">{s.copies.map(c => <li key={c.name}><span>{weekdayName(c.taken)}, {monthDay(c.taken)} at {clock(c.taken)}{c.why !== 'day' && <span class="mute">, {c.why === 'update' ? 'before an update' : 'before you went back'}</span>}</span><button class="link" aria-label={`Look at the copy from ${weekdayName(c.taken)} at ${clock(c.taken)}`} onClick={() => { void putBack(c.name, true) }}>Look at it</button></li>)}</ul></details>}
      <p><a class="button" href="/api/backup" download>Save a backup</a></p><p class="fine">One file with everything in it, to keep somewhere else: {s.hosted ? 'in case you move, or something breaks' : 'for a new computer, or in case this one breaks'}. Your calendar password isn't in it, but your resume and phone number are, so keep it somewhere private. You can also have <a href="/api/export.csv">your jobs as a spreadsheet</a>.</p>
    </section>
  )
}

function PhoneCode({ url }: { url: string }) {
  const q = qrcode(0, 'M'); q.addData(url); q.make()
  const n = q.getModuleCount(), all = [...Array(n).keys()], d = all.flatMap(y => all.filter(x => q.isDark(y, x)).map(x => `M${x + 4} ${y + 4}h1v1h-1z`)).join('')
  return <svg class="qr" viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label="A code to point your phone's camera at" shape-rendering="crispEdges"><path fill="#fff" d={`M0 0h${n + 8}v${n + 8}H0z`} /><path fill="#000" d={d} /></svg>
}
function PhonePart({ p }: { p: NonNullable<SetupData['phone']> }) {
  const { run, busy, problem } = useAct(), home = p.links.find(l => !l.anywhere), away = p.links.find(l => l.anywhere), at = home ?? away
  return (
    <section id="phone"><h2>Your phone</h2>
      {p.wall?.kind === 'shut' && !away ? <><p>Your phone can't reach this page yet. This program runs in Linux inside Windows (WSL), and Windows keeps your home network out of it.</p><p>Ask your agent to turn on WSL's mirrored networking. It needs Windows 11. Restarting WSL closes this page and your agent, so start them again afterward, then come back here.</p></>
        : !p.on ? <><p>Open this page on your phone, whenever it's on the same wifi as this computer.</p><p><button class="ink" disabled={busy} onClick={() => { void run('phone', { on: true }) }}>Show me the code</button></p></>
        : <>{home && p.wall?.command && <><p><b>First, once, on this computer.</b> Windows turns your phone away until you let it in.</p><ol class="steps"><li>Press <b>Copy</b> here:<Code>{p.wall.command}</Code></li><li>Press Start, type <b>PowerShell</b>, and choose <b>Run as administrator</b>. When Windows asks if it may make changes, press <b>Yes</b>.</li><li>Press <b>Ctrl+V</b> to paste, then <b>Enter</b>.</li></ol><p class="fine">It worked if the code below opens this page on your phone. Windows will let in any device on the same wifi as this computer, but only to this page, and only with the code.</p></>}
          {at ? <div class="pair"><PhoneCode url={at.url} /><div><p><b>Point your phone's camera at this</b> and tap the link. Then add the page to your home screen.</p><p>It works {home ? 'on the same wifi, ' : ''}while your agent is open on this computer.</p><p class="fine">Anyone with this code can read your job hunt, so use it on wifi you trust and don't share it.</p><p class="row"><Copy text={at.url} label="Copy the link" /></p></div></div>
          : <p>It's on, but this computer isn't on a network your phone could share. Join your wifi, then come back here.</p>}
        {home && away && <p>Away from home too, through Tailscale: <Copy text={away.url} label="Copy that link" /></p>}
        {home && <details><summary>Nothing opens on the phone?</summary><p>Check that it's on the same wifi, not on mobile data. {p.wall ? 'If it is, do the Windows step above.' : 'If it is, this computer\'s firewall is probably in the way: let Node.js accept connections on private networks.'} Guest wifi often keeps devices apart too.</p></details>}
        <p><button class="link" disabled={busy} onClick={() => { void run('phone', { on: false }) }}>Turn it off and sign every phone out</button></p></>}
      <Problem>{problem}</Problem></section>
  )
}

export function Setup({ s, part }: { s: State, part: string | null }) {
  const { data, error } = useData<SetupData>('/api/setup'), ready = data !== null, first = !s.agent_seen && !s.demo
  useEffect(() => { if (part && ready) document.getElementById(part)?.scrollIntoView() }, [part, ready])
  return <main class="setup"><h1>Setup</h1><Problem>{error}</Problem>{!data ? !error && <Loading /> : <>{first && !data.on_phone && !data.hosted && <Connect s={data} />}<RulesPart r={s.rules} guessed={s.hours_guessed} />{!data.on_phone && <CalendarPart s={data} now={s.now} />}{data.phone && <PhonePart p={data.phone} />}<BoardsPart s={data} />{data.on_phone ? <section id="data"><h2>Everything else</h2><p>Your calendar, your agent and your backups are set up at the computer.</p></section> : <>{!first && !data.hosted && <Connect s={data} />}<DataPart s={data} /></>}</>}</main>
}
export { Copy }
