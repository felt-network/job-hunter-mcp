import type { Contact } from '../src/contacts.ts'
import { count, dateKey, type Rules, type State, useAct, useData } from './lib.ts'
import { Copy, Loading, Problem } from './ui.tsx'

export type Log = { claiming: Rules['claiming'], from: string, to: string, due: { from: string, to: string, contacts: number } | null, pick: Contact[], rows: Contact[] }

const day = (d: string, o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(Date.parse(`${d}T12:00Z`))
const shown = (d: string): string => day(d, { weekday: 'short', month: 'short', day: 'numeric' })
const typed = (d: string): string => day(d, { month: '2-digit', day: '2-digit', year: 'numeric' })
const plus = (d: string, n: number): string => new Date(Date.parse(`${d}T12:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const keyOf = (c: Contact): string => `${c.job_id}.${c.date}.${c.what}`

function Row({ c }: { c: Contact }) {
  const fields: [string, string][] = [['Date', typed(c.date)], ['Employer', c.company], ['Job', c.role], ['How', c.how], ...(c.url ? [['Link', c.url] as [string, string]] : [])]
  return (
    <li class="contact">
      <h3>{c.company}<span class="mute">, {shown(c.date)}</span></h3>
      {(!c.confirmed || !c.new_to_them || c.what === 'Interview') && <p class="fine">{[c.what === 'Interview' && 'An interview', !c.confirmed && 'No confirmation saved', !c.new_to_them && 'You\'d applied to this company before'].filter(Boolean).join('. ')}.</p>}
      <dl>{fields.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><span>{v}</span><Copy text={v} /></dd></div>)}</dl>
    </li>
  )
}

function Filed({ due }: { due: NonNullable<Log['due']> }) {
  const { run, busy, problem } = useAct()
  return <div class="ask filed"><p>Filed your claim for {shown(due.from)} to {shown(due.to)}? Tell us and this stops showing on Today until next week.</p><button disabled={busy} onClick={() => { void run('claim_filed', { to: due.to }) }}>I filed it</button><Problem>{problem}</Problem></div>
}

export function WorkLog({ s, from }: { s: State, from: string | null }) {
  const { data: d, error } = useData<Log>(`/api/contacts${from ? `?from=${from}` : ''}`)
  if (error) return <main class="log"><h1>Work search log</h1><Problem>{error}</Problem></main>
  if (!d) return <main class="log"><h1>Work search log</h1><Loading /></main>
  const c = d.claiming, today = dateKey(s.now), picked = new Set(d.pick.map(keyOf))
  const firstsFirst = (xs: Contact[]) => [...xs.filter(x => x.new_to_them), ...xs.filter(x => !x.new_to_them)]
  const rest = d.rows.filter(x => !picked.has(keyOf(x))), restNew = rest.filter(x => x.new_to_them), restOld = rest.filter(x => !x.new_to_them)
  return (
    <main class="log">
      <h1>Work search log</h1>
      <p class="lede">Your job contacts by week, for your unemployment claim. Copy each one into the state's form.</p>
      {!c && <p class="nudge">Tell your agent if you're claiming unemployment, and which state. It will look up the state's week and set this up, so the right days land in each week.</p>}
      <nav class="weeks" aria-label="Weeks">
        <a href={`#/log/${plus(d.from, -7)}`}>← Week before</a>
        <h2>{shown(d.from)} to {shown(d.to)}</h2>
        {d.to < today ? <a href={`#/log/${plus(d.from, 7)}`}>Week after →</a> : <span />}
      </nav>
      {d.due && d.due.from === d.from && <Filed due={d.due} />}
      <p class="count"><b>{count(d.rows.length, 'contact')}</b> {d.to < today ? 'that week' : 'this week'}.{c?.contacts ? <> {c.place} asks for {c.contacts}. {c.page ? <a href={c.page} target="_blank" rel="noopener">Check what counts</a> : 'Check with the state what counts.'}</> : c?.page && <> <a href={c.page} target="_blank" rel="noopener">Check what counts</a></>}</p>
      {d.rows.length === 0 ? <p class="mute">Nothing is logged for these days. If you applied somewhere, tell your agent the day and it will add it.</p> : <>
        {d.pick.length < d.rows.length && <h2 class="sub">Start with these {d.pick.length}</h2>}
        <ul class="contacts">{firstsFirst(d.pick).map(x => <Row key={keyOf(x)} c={x} />)}</ul>
        {rest.length > 0 && <details class="rest"><summary>The other {rest.length}</summary>
          <ul class="contacts">{restNew.map(x => <Row key={keyOf(x)} c={x} />)}</ul>
          {restOld.length > 0 && <><h3 class="sub">You'd applied to these companies before</h3><ul class="contacts">{restOld.map(x => <Row key={keyOf(x)} c={x} />)}</ul></>}
        </details>}
      </>}
      <p class="fine">The claim is yours to file and sign. <a href="/api/contacts.csv" download>Download every week as a spreadsheet</a></p>
    </main>
  )
}

export function ClaimCard() {
  const { data: d } = useData<Log>('/api/contacts')
  if (!d?.due) return null
  return <div class="ask claim"><h2>For your unemployment claim this week</h2><p>{count(d.due.contacts, 'contact')} from {shown(d.due.from)} to {shown(d.due.to)}. <a href="#/log">Open the log</a></p></div>
}
