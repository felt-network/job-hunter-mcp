import { useEffect, useState } from 'preact/hooks'
import { ageOf } from '../src/text.ts'
import { clock, count, daysSince, FIT_NAME, go, type HuntEvent, type Insights, type Job, load, type Meeting, monthDay, payText, shortDay, since, type Stage, STAGE_NAME, type State, type Tab, timeKnown, useAct, useData, without, underFloor } from './lib.ts'
import { NewMeeting } from './meeting.tsx'
import { Area, Field, filled, formData, Loading, Pick, Problem, Sheet } from './ui.tsx'

function WaitBar({ sent, now, half, quiet }: { sent: string, now: string, half: number | null, quiet: number }) {
  const day = Math.floor(daysSince(sent, now)), top = quiet * 1.2
  return <span class="wait"><span class="track" aria-hidden="true"><i style={{ width: `${Math.min(1, day / top) * 100}%` }} />{half !== null && <b style={{ left: `${(half / top) * 100}%` }} />}<b style={{ left: `${(quiet / top) * 100}%` }} /></span><span class="words">Day {day}</span></span>
}

const TAB_NAMES: [Tab, string][] = [['open', 'Open'], ['saved', 'Saved'], ['waiting', 'Waiting'], ['talking', 'Talking'], ['interviewing', 'Interviewing'], ['offer', 'Offers'], ['quiet', 'Gone quiet'], ['rejected', 'They said no'], ['ended', 'Ended']]

const GROUPS = ['Booked', 'Offers', 'In conversation', 'Worth applying to', 'Waiting to hear'] as const

function About({ tab, i, counts }: { tab: string, i: Insights, counts: State['counts'] }) {
  if (tab === 'quiet' && counts.quiet > 0) return <p class="fine">No word for over {i.quiet_after} days. {i.quiet_is_measured ? 'Nine in ten of your replies had come by then, so most of these are a no that nobody sent.' : 'That\'s a guess until you have ten replies to go by.'} If one writes back, it moves out of here by itself.</p>
  if (tab === 'waiting' && counts.waiting > 0) return <p class="fine">The bar is days since you applied. {i.curve.half !== null ? `The marks are day ${i.curve.half}, when half of your replies have come, and day ${i.quiet_after}, when nine in ten have.` : `The mark is day ${i.quiet_after}. It moves once you have ten replies to go by.`}</p>
  return null
}

export function Jobs({ s, query, open }: { s: State, query: URLSearchParams, open: number | null }) {
  const want = query.get('tab'), tab = TAB_NAMES.some(t => t[0] === want) ? want! : 'open', [text, setText] = useState(''), [typed, setTyped] = useState(''), [more, setMore] = useState<Job[]>([]), [adding, setAdding] = useState(query.has('add')), [skipped, setSkipped] = useState<Job | null>(null), undo = useAct()
  useEffect(() => { if (query.has('add')) setAdding(true) }, [query.has('add')])
  useEffect(() => { const t = setTimeout(() => setText(typed), 180); return () => clearTimeout(t) }, [typed])
  const path = `/api/jobs?${new URLSearchParams(text ? { text } : { tab })}`
  const { data, error } = useData<{ rows: Job[], total: number }>(path), i = useData<Insights>('/api/insights').data
  useEffect(() => setMore([]), [path])
  const rows = [...data?.rows ?? [], ...more.filter(m => !data?.rows.some(r => r.id === m.id))], next = new Map([...s.meetings].reverse().map(m => [m.job_id, m])), tail = query.has('tab') ? `?tab=${tab}` : '', asked = new Set(s.asks.filter(a => a.kind === 'question').flatMap(a => a.jobs.map(j => j.id)))
  const group = (j: Job): typeof GROUPS[number] => (next.has(j.id) ? 'Booked' : j.stage === 'offer' ? 'Offers' : j.stage === 'saved' ? 'Worth applying to' : j.stage === 'applied' ? 'Waiting to hear' : 'In conversation')
  const parts: { name: string | null, rows: Job[] }[] = tab === 'open' && !text ? GROUPS.map(name => ({ name, rows: rows.filter(j => group(j) === name) })).filter(p => p.rows.length) : [{ name: null, rows }]
  const state = (j: Job) => {
    const m = next.get(j.id)
    if (m) return <><span class="tag meet">{shortDay(m.starts)}, {clock(m.starts)}</span></>
    if (j.stage === 'applied' && j.applied_at && i && tab !== 'quiet') return <WaitBar sent={j.applied_at} now={s.now} half={i.curve.half} quiet={i.quiet_after} />
    return <>{asked.has(j.id) ? <span class="tag you">Question for you</span> : (text || tab === 'ended' || j.stage === 'interviewing') && <span class={`tag s-${j.stage}`}>{STAGE_NAME[j.stage]}</span>}<span class="mute">{j.stage === 'saved' ? j.fit !== null && <b class={`fit-${j.fit}`}>{FIT_NAME[j.fit]}</b> : j.stage === 'applied' ? `sent ${monthDay(j.applied_at!)}` : `last word ${monthDay(j.last_at)}`}</span></>
  }
  return (
    <main>
      <div class="head"><h1>Jobs</h1><button onClick={() => setAdding(true)}>Add one yourself</button></div>
      <div class="tools"><input type="search" class="search" aria-label="Search jobs" placeholder="Company, role or a person" value={typed} onInput={e => setTyped(e.currentTarget.value)} />
        {!text && <nav class="tabs" aria-label="Filter jobs">{TAB_NAMES.filter(([k]) => k === 'open' || s.counts[k] > 0).map(([k, name]) => <a href={k === 'open' ? '#/jobs' : `#/jobs?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{name} <span>{s.counts[k].toLocaleString()}</span></a>)}</nav>}</div>
      {i && !text && <About tab={tab} i={i} counts={s.counts} />}
      <Problem>{error}</Problem>
      {skipped && <p class="undo" role="status">Skipped {skipped.company}. <button class="link" onClick={() => { void undo.run('decide', { job_id: skipped.id, say: null }).then((r) => { if (r) setSkipped(null) }) }}>Undo</button></p>}
      {!data ? <Loading /> : rows.length === 0 ? <p class="mute">{text ? `Nothing matches "${text}".` : tab === 'open' ? 'Nothing is open yet. Your agent adds jobs as it finds them.' : 'Nothing here.'}</p> : (
        parts.map(({ name, rows }) => <section class="jobs-part" key={name} aria-label={name ?? 'Jobs'}>{name && <h2>{name}</h2>}{name === 'Waiting to hear' && i && <About tab="waiting" i={i} counts={s.counts} />}<ul class="jobs">{rows.map(j => (
          <li key={j.id}><a href={`#/jobs/${j.id}${tail}`}>
            <span class="who"><b>{j.company}</b><span>{j.role}</span></span>
            <span class="facts">{[payText(j), j.place].filter(Boolean).join(', ')}{j.stage === 'saved' && <Age j={j} now={s.now} />}</span>
            <span class="state">{state(j)}</span>
            {j.stage === 'saved' && j.fit_why && <span class="why">{j.fit_why}</span>}
          </a>{j.stage === 'saved' && !text && <Decide j={j} s={s} onSkip={() => setSkipped(j)} />}</li>))}</ul></section>)
      )}
      {data && rows.length < data.total && <button class="more" onClick={() => { void load<{ rows: Job[] }>(`${path}&offset=${rows.length}`).then(d => setMore([...more, ...d.rows])) }}>Show more ({(data.total - rows.length).toLocaleString()} left)</button>}
      {open !== null && <JobSheet id={open} s={s} onClose={() => go(`/jobs${tail}`)} onOther={n => go(`/jobs/${n}${tail}`)} />}
      {adding && <AddJob onClose={() => { setAdding(false); if (query.has('add')) go('/jobs') }} />}
    </main>
  )
}

function Age({ j, now }: { j: Job, now: string }) {
  if (!j.posted) return null
  const { words, old } = ageOf(j.posted, now)
  return <span class={old ? 'age old' : 'age'}>{old ? 'First posted' : 'Posted'} {words} ago</span>
}

function Decide({ j, s, onSkip }: { j: Job, s: State, onSkip?: () => void }) {
  const { run, busy, problem } = useAct(), say = (d: 'Apply' | 'Skip' | null) => { void run('decide', { job_id: j.id, say: d }).then((r) => { if (r && d === 'Skip') onSkip?.() }) }
  const sent = () => { void run('log', { job_id: j.id, kind: 'applied', text: 'You sent it yourself' }) }, self = s.rules.agent_applies === 'never'
  const form = (cls: string) => j.url && /^https?:/.test(j.url) && <a class={cls} href={j.url} target="_blank" rel="noreferrer">Open the form</a>
  const low = underFloor(j, s.rules)
  if (j.stage === 'skipped') return <><p class="decide">You're not applying to this one. <button class="link" disabled={busy} onClick={() => say(null)}>Bring it back</button></p><Problem>{problem}</Problem></>
  if (!self && s.to_apply.includes(j.id)) return <><p class="decide" role="status">You said apply. Your agent sends it when you next talk to it. <button class="link" disabled={busy} onClick={() => say(null)}>Undo</button></p><p class="fine">Did it yourself? {form('')} <button class="link" disabled={busy} onClick={sent}>Mark it sent</button></p><Problem>{problem}</Problem></>
  return <>{low && <p class="low"><b>Under your pay floor.</b> {low}</p>}<div class="row decide" role="group" aria-label={`${j.company}, ${j.role}`}>{self ? <>{form('button ink')}<button disabled={busy} onClick={sent}>I sent it</button></> : <button class="ink" disabled={busy} onClick={() => say('Apply')}>Apply</button>}<button disabled={busy} onClick={() => say('Skip')}>Skip</button></div><Problem>{problem}</Problem></>
}

type Need = { ask: string, have: string | null, must: boolean, fresh?: boolean }
const needsOf = (j: Job): Need[] => (j.needs === null ? [] : JSON.parse(j.needs) as Need[])
function Verdict({ j }: { j: Job }) {
  if (!j.fit && !j.fit_why) return null
  if (j.fit && j.stage === 'saved' && needsOf(j).some(n => n.fresh)) return <><p><b>{FIT_NAME[j.fit]}, before your change.</b> {j.fit_why}</p><p class="fine">Your agent judges it again next time it runs.</p></>
  return <p>{j.fit && <b>{FIT_NAME[j.fit]}.</b>} {j.fit_why}</p>
}
function Ask({ j, n }: { j: Job, n: Need }) {
  const { run, busy, problem } = useAct(), [open, setOpen] = useState(false), say = (have: string | null) => { void run('have_it', { job_id: j.id, ask: n.ask, have }).then((r) => { if (r) setOpen(false) }) }
  return (
    <li class={n.have ? '' : n.must ? 'gap must' : 'gap'}><p><b>{n.ask}</b>{!n.have && !n.must && <span class="mute"> (nice to have)</span>}</p>
      {open ? <form class="row" onSubmit={(e) => { say(formData(e).have!) }}><input name="have" aria-label={`What you have for: ${n.ask}`} placeholder="In a few words" defaultValue={n.have ?? ''} required autocomplete="off" /><button class="ink" disabled={busy}>Save</button>{n.have && <button type="button" disabled={busy} onClick={() => say(null)}>I don't have this</button>}<button type="button" class="plain" onClick={() => setOpen(false)}>Back</button></form>
        : n.have ? <p>{n.have} <button class="link quiet" aria-label={`Change what you have for: ${n.ask}`} onClick={() => setOpen(true)}>Change</button></p> : <button class="link" onClick={() => setOpen(true)}>I do have this</button>}<Problem>{problem}</Problem></li>
  )
}
function Match({ j, whole }: { j: Job, whole?: boolean }) {
  const needs = needsOf(j), gaps = needs.filter(n => !n.have).sort((a, b) => Number(b.must) - Number(a.must)), met = needs.filter(n => n.have)
  if (needs.length === 0) return null
  return (
    <div class="match">
      {gaps.length > 0 && <><h4>Nothing you've said covers</h4><ul>{gaps.map(n => <Ask key={n.ask} j={j} n={n} />)}</ul></>}
      {whole ? met.length > 0 && <><h4>You have</h4><ul>{met.map(n => <Ask key={n.ask} j={j} n={n} />)}</ul></> : <p class="fine">{gaps.length === 0 ? 'You have everything they ask for.' : `You have ${met.length === 0 ? 'none' : met.length} of the ${needs.length} things they ask for.`}</p>}
    </div>
  )
}

export function ToDecide({ s }: { s: State }) {
  const { rows, total } = s.to_decide, [skipped, setSkipped] = useState<Job | null>(null), undo = useAct()
  if (rows.length === 0 && !skipped) return null
  return (
    <section class="to-decide" aria-labelledby="decide"><h2 id="decide">{s.rules.agent_applies === 'never' ? 'Jobs to apply to' : 'Jobs to decide on'}</h2>
      {skipped && <p class="undo" role="status">Skipped {skipped.company}. <button class="link" onClick={() => { void undo.run('decide', { job_id: skipped.id, say: null }).then((r) => { if (r) setSkipped(null) }) }}>Undo</button></p>}
      <ul>{rows.map(j => <li key={j.id}><h3><a href={`#/jobs/${j.id}`}>{j.company}</a>, {j.role}</h3><p class="mute">{[payText(j), j.place].filter(Boolean).join(', ')}<Age j={j} now={s.now} /></p><Verdict j={j} /><Match j={j} /><Decide j={j} s={s} onSkip={() => setSkipped(j)} /></li>)}</ul>
      {total > rows.length && <p><a href="#/jobs?tab=saved">See all {total.toLocaleString()}</a></p>}</section>
  )
}

type Read = { read: boolean, company?: string, role?: string, place?: string, description?: string, url?: string }
function AddJob({ onClose }: { onClose: () => void }) {
  const { run, busy, problem } = useAct(), look = useAct(), [got, setGot] = useState<Read | null>(null), [tried, setTried] = useState('')
  const read = (url: string) => { const u = url.trim(); if (!/^https?:\/\/\S+$/.test(u) || u === tried) return; setTried(u); void look.run('read_link', { url: u }).then((r) => { if (r) setGot(r as Read) }) }
  const v = got?.read ? got : null
  return <Sheet title="Add a job" sub="Your agent reads it when you next talk to it, and says how well it fits." onClose={onClose}><form key={v ? 'read' : 'blank'} onSubmit={(e) => { void run('add_job', filled(formData(e))).then((r) => { if (r) { onClose(); go(`/jobs/${(r as { job: Job }).job.id}`) } }) }}>
    <Field label="Link to it" name="url" type="url" defaultValue={v?.url ?? tried} onPaste={(e) => { const t = e.clipboardData?.getData('text') ?? ''; setTimeout(() => read(t), 0) }} onBlur={e => read(e.currentTarget.value)} hint={look.busy ? 'Reading it…' : v ? 'Read from the company\'s own job board. Check it over.' : got ? 'This one can\'t be read from here. Fill in the rest yourself.' : 'For a Greenhouse, Lever, Ashby or Workable posting, the rest fills itself in.'} /><Problem>{look.problem}</Problem>
    <Field label="Company" name="company" required defaultValue={v?.company} /><Field label="Role" name="role" required defaultValue={v?.role} /><Area label="The posting" name="description" rows={8} defaultValue={v?.description} hint="Copy all of it and paste it here. The pay is picked out for you" /><div class="pair"><Field label="Where the job is" name="place" defaultValue={v?.place} /><Field label="Where you found it" name="source" /></div><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Add it</button></div></form></Sheet>
}

const SAY: Record<string, string> = { saved: 'Saved', applied: 'Applied', receipt: 'They confirmed they got it', reply: 'They wrote', answered: 'Answered', follow_up: 'Nudged them', interviewed: 'Interview', offer: 'Offer', accepted: 'Accepted', rejected: 'They said no', withdrawn: 'Pulled out', closed: 'Posting closed', skipped: 'Skipped', note: 'Note', booked: 'Booked', moved: 'Moved', cancelled: 'Cancelled', missed: 'Missed' }
const BY: Record<string, string> = { you: 'you', agent: 'your agent', calendar: 'your calendar', import: 'import' }

const LOGGED = new Set<string>(['applied', 'receipt', 'reply', 'answered', 'follow_up', 'interviewed', 'offer', 'accepted', 'rejected', 'withdrawn', 'closed', 'skipped', 'note'])

export function JobSheet({ id, s, onClose, onOther }: { id: number, s: State, onClose: () => void, onOther: (id: number) => void }) {
  const { data, error } = useData<{ job: Job, catches: string[], events: HuntEvent[], meetings: Meeting[], others: Job[] }>(`/api/jobs/${id}`), [mode, setMode] = useState<'read' | 'log' | 'book'>('read'), [kind, setKind] = useState('note'), [sure, setSure] = useState<number | null>(null), { run, busy, problem } = useAct()
  if (error) return <Sheet title="Not found" onClose={onClose}><Problem>{error}</Problem></Sheet>
  if (!data || data.job.id !== id) return null
  const { job: j, events, others } = data, now = s.now
  if (mode === 'book') return <NewMeeting job={j} onClose={() => setMode('read')} />
  const facts = [payText(j), j.place, j.source && `found on ${j.source}`].filter(Boolean).join(', ')
  return (
    <Sheet title={j.company} sub={j.role} onClose={onClose}>
      <p><span class={`tag s-${j.stage}`}>{STAGE_NAME[j.stage]}</span> {facts}{!j.applied_at && <Age j={j} now={s.now} />}</p>
      <Verdict j={j} />
      <Match j={j} whole />
      {data.catches.length > 0 && <div class="catches"><h3>In their words</h3><ul>{data.catches.map(c => <li>{c}</li>)}</ul></div>}
      {(j.stage === 'saved' || (j.stage === 'skipped' && !j.applied_at)) && <Decide j={j} s={s} />}
      <div class="row">{j.url && <a class="button quiet" href={j.url} target="_blank" rel="noreferrer">See the posting</a>}<button onClick={() => setMode(mode === 'log' ? 'read' : 'log')}>Write something down</button><button onClick={() => setMode('book')}>Book a meeting</button></div>
      {mode === 'log' && <form class="inset" onSubmit={(e) => { const d = formData(e); void (kind === 'task' ? run('add_task', { job_id: id, what: d.text, ...filled({ due: d.due!, link: d.link! }) }) : run('log', { job_id: id, kind: d.kind, text: d.text, ...(d.kind === 'reply' ? { needs_reply: d.waiting === 'on' } : {}) })).then((r) => { if (r) setMode('read') }) }}>
        <Pick label="What happened" name="kind" value={kind} onChange={e => setKind(e.currentTarget.value)} options={[['note', 'Just a note'], ...(j.applied_at ? [] : [['applied', 'I applied']] as [string, string][]), ['reply', 'They wrote to me'], ...(j.applied_at ? [['task', 'They want me to do something']] as [string, string][] : []), ['answered', 'I answered them'], ['interviewed', 'We talked'], ['offer', 'They made an offer'], ['rejected', 'They said no'], ['withdrawn', 'I pulled out'], ['closed', 'The posting is gone']]} />
        <Area label={kind === 'task' ? 'What they want' : 'In a line or two'} name="text" required rows={2} />{kind === 'reply' && <label class="tick"><input type="checkbox" name="waiting" defaultChecked /> They're waiting for an answer</label>}{kind === 'task' && <div class="pair"><Field label="Due" name="due" type="datetime-local" /><Field label="Link to it" name="link" type="url" /></div>}<Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button></div></form>}
      <h3>The story so far</h3>
      <ol class="story">{[...events].reverse().map(e => <li class={`k-${e.kind}`}><p><b>{SAY[e.kind]}</b>{e.person && `, ${e.person}`}{e.needs_reply === 1 && !e.answered_at && <span class="tag you">waiting {since(e.at, now)}</span>}</p>{e.text && !(e.kind === 'saved' && (e.text === j.fit_why || e.text === 'Saved')) && <p>{without(e.text, j.company)}</p>}<p class="fine">{[shortDay(e.at), timeKnown(e.at)].filter(Boolean).join(', ')}, written down by {BY[e.who] ?? e.who}{LOGGED.has(e.kind) && <> <button class="link" disabled={busy} onClick={() => setSure(sure === e.id ? null : e.id)}>That's wrong</button></>}</p>{sure === e.id && <div class="row"><button class="ink" disabled={busy} onClick={() => { void run('take_back', { id: e.id }).then((r) => { if (r) setSure(null) }) }}>Remove this entry</button><button onClick={() => setSure(null)}>Keep it</button></div>}</li>)}</ol>{mode === 'read' && <Problem>{problem}</Problem>}
      {others.length > 0 && <><h3>Also at {j.company}</h3><ul class="then">{others.map(o => <li><button class="link" onClick={() => onOther(o.id)}>{o.role}</button><span>{STAGE_NAME[o.stage]}</span></li>)}</ul></>}
      {j.description && <details><summary>The posting, as it was when it was saved</summary><div class="posting">{j.description}</div></details>}
      <p class="fine">{count(events.length, 'entry', 'entries')}. Job #{j.id}, if you want to tell your agent about it.</p>
    </Sheet>
  )
}
export type { Stage }
