import { Answered, AskCard, type Done } from './ask.tsx'
import { useEffect, useRef, useState } from 'preact/hooks'
import { ageOf } from '../src/text.ts'
import { atTime, byDay, clock, count, dateKey, daysSince, FIT_NAME, go, type GotTo, type HuntEvent, type Insights, type Job, load, type Meeting, monthDay, type No, payFor, shortDay, since, type Stage, STAGE_NAME, type State, type Tab, timeKnown, useAct, useData, without, underFloor, type Gap } from './lib.ts'
import { Hand, YourFile, Match, needsOf, Told } from './match.tsx'
import { offerOf } from '../src/offer.ts'
import { sponsors } from '../src/sponsor.ts'
import { OfferCard } from './offer.tsx'
import { NewMeeting, Notes } from './meeting.tsx'
import { Area, Field, filled, formData, Loading, Pick, Problem, Sheet } from './ui.tsx'

const TAB_NAMES: [Tab, string][] = [['open', 'Open'], ['saved', 'Saved'], ['waiting', 'Waiting'], ['talking', 'Talking'], ['interviewing', 'Interviewing'], ['offer', 'Offers'], ['quiet', 'Gone quiet'], ['rejected', 'They said no'], ['ended', 'Ended']]

const WHERE = ['Offers', 'Booked', 'In conversation', 'Worth applying to']
function waits(i: Insights): { name: string, about: string, has: (day: number) => boolean }[] {
  const half = i.curve.half, end = `With no word by day ${i.quiet_after}, a job moves to Gone quiet.`
  if (half === null) return [{ name: 'Waiting to hear', about: end, has: () => true }]
  return [{ name: `Sent in the last ${half} days`, about: 'Still early. Half of your replies take longer than this.', has: d => d <= half }, { name: 'Sent before that', about: `Half of your replies had come by now. ${end}`, has: d => d > half }]
}

function About({ tab, i, counts }: { tab: string, i: Insights, counts: State['counts'] }) {
  if (tab === 'quiet' && counts.quiet > 0) return <p class="fine">No word for over {i.quiet_after} days. {i.quiet_is_measured ? 'Nine in ten of your replies had come by then, so most of these are a no that nobody sent.' : 'That\'s a guess until you have ten replies to go by.'} If one writes back, it moves out of here by itself.</p>
  return null
}

const openAsks = (s: State, id: number) => s.asks.filter(a => a.kind === 'question' && a.jobs.some(x => x.id === id))
const MANY = 8
const NOS: [GotTo, string, string][] = [['talked', 'After you talked', 'The ones worth a look back: what they asked, and what you would say now.'], ['wrote', 'After they wrote to you', ''], ['form', 'Before anyone spoke to you', 'Decided on the form and resume alone. It says nothing about how you come across.']]
const SLIM = new Set<Stage>(['applied', 'rejected', 'withdrawn', 'closed', 'skipped'])
export function Jobs({ s, query, open }: { s: State, query: URLSearchParams, open: number | null }) {
  const want = query.get('tab'), tab = TAB_NAMES.some(t => t[0] === want) ? want! : 'open', [text, setText] = useState(''), [typed, setTyped] = useState(''), [more, setMore] = useState<(Job & Partial<No>)[]>([]), [adding, setAdding] = useState(query.has('add')), [skipped, setSkipped] = useState<Job | null>(null), undo = useAct()
  useEffect(() => { if (query.has('add')) setAdding(true) }, [query.has('add')])
  useEffect(() => { const t = setTimeout(() => setText(typed), 180); return () => clearTimeout(t) }, [typed])
  const path = `/api/jobs?${new URLSearchParams(text ? { text } : { tab })}`
  const { data, error } = useData<{ rows: (Job & Partial<No>)[], total: number, counts?: Record<GotTo, number> }>(path), i = useData<Insights>('/api/insights').data
  useEffect(() => setMore([]), [path])
  const strip = useRef<HTMLElement>(null)
  useEffect(() => { const on = strip.current?.querySelector<HTMLElement>('[aria-current]'); if (on) strip.current!.scrollLeft = on.offsetLeft - strip.current!.offsetLeft - 60 }, [tab, text])
  const rows = [...data?.rows ?? [], ...more.filter(m => !data?.rows.some(r => r.id === m.id))], next = new Map([...s.meetings].reverse().map(m => [m.job_id, m])), tail = query.has('tab') ? `?tab=${tab}` : '', folds = !text && tab === 'open' && s.counts.waiting > MANY
  const group = (j: Job): string => (j.stage === 'offer' ? 'Offers' : next.has(j.id) ? 'Booked' : j.stage === 'saved' ? 'Worth applying to' : 'In conversation'), still = (j: Job) => j.stage === 'applied' && !next.has(j.id)
  const split = !text && (tab === 'open' || tab === 'waiting'), parts: { name: string | null, about?: string, rows: (Job & Partial<No>)[] }[] = data?.counts ? NOS.map(([k, name, about]) => ({ name: `${name}, ${data.counts![k].toLocaleString()}`, about, rows: rows.filter(j => j.got_to === k) })).filter(p => p.rows.length) : split && i
    ? [...WHERE.map(name => ({ name, rows: rows.filter(j => !still(j) && group(j) === name) })), ...(folds ? [] : waits(i)).map(w => ({ name: w.name, about: w.about, rows: rows.filter(j => still(j) && j.applied_at !== null && w.has(Math.floor(daysSince(j.applied_at, s.now)))) })), ...(folds ? [] : [{ name: 'Sent, date not known', about: 'Results can\'t count these. If you remember when you sent one, open it and say when.', rows: rows.filter(j => still(j) && j.applied_at === null) }])].filter(p => p.rows.length)
    : [{ name: null, rows }]
  const state = (j: Job) => {
    const m = next.get(j.id)
    if (j.stage === 'offer' && offerOf(j).pay) return <span class="mute">{offerOf(j).pay}{offerOf(j).answer_by && `, answer by ${byDay(offerOf(j).answer_by!, s.now)}`}</span>
    if (m) return <><span class="tag meet">{shortDay(m.starts)}, {atTime(m)}</span></>
    return <>{(text || tab === 'ended' || tab === 'open' && j.stage === 'interviewing') && <span class={`tag s-${j.stage}`}>{STAGE_NAME[j.stage]}</span>}<span class="mute">{j.stage === 'saved' ? j.fit !== null && <b class={`fit-${j.fit}`}>{FIT_NAME[j.fit]}</b>  : j.stage === 'applied' ? j.applied_at ? `sent ${monthDay(j.applied_at)}` : '' : tab === 'rejected' && !text && j.applied_at && j.last_at === j.applied_at ? `sent ${monthDay(j.applied_at)}` : tab === 'rejected' && !text && j.applied_at ? `no ${after(j)}` : `last word ${monthDay(j.last_at)}`}</span></>
  }
  const heldBy = (j: Job) => (!text && j.stage === 'saved' && !s.full.some(f => f.job_id === j.id) ? openAsks(s, j.id)[0] : undefined)
  const byAsk = (rows: Job[]) => s.asks.map(a => [a, rows.filter(j => heldBy(j)?.id === a.id)] as const).filter(([, held]) => held.length).sort((a, b) => b[1].length - a[1].length)
  const row = (j: Job & Partial<No>) => (
    <li key={j.id}><a class={heldBy(j) || SLIM.has(j.stage) && !next.has(j.id) ? 'slim' : ''} href={`#/jobs/${j.id}${tail}`}>
      <span class="who"><b>{j.company}</b> <span>{j.role}</span></span>
      <span class="facts">{[payFor(j, s.rules), j.place].filter(Boolean).join(', ')}{j.stage === 'saved' && !heldBy(j) && <Age j={j} now={s.now} />}</span>
      <span class="state">{state(j)}{j.stage !== 'saved' && openAsks(s, j.id).length > 0 && <span class="needs-you">A question for you</span>}</span>
      {j.stage === 'saved' && j.fit_why && !heldBy(j) && <span class="why">{j.fit_why}</span>}
      {(j.got_to === 'talked' || j.got_to === 'wrote') && j.said && <span class="why">{without(j.said, j.company)}</span>}
    </a>{j.stage === 'saved' && !text && !heldBy(j) && <Decide j={j} s={s} onSkip={() => setSkipped(j)} />}</li>)
  return (
    <main>
      <div class="head"><h1>Jobs</h1>{s.rules.claiming && <a href="#/log">Work search log</a>}<button onClick={() => setAdding(true)}>Add one yourself</button></div>
      <div class="tools"><input type="search" class="search" aria-label="Search jobs" placeholder="Company, role or a person" value={typed} onInput={e => setTyped(e.currentTarget.value)} />
        {!text && <nav class="tabs" aria-label="Filter jobs" ref={strip}>{TAB_NAMES.filter(([k]) => k === 'open' || s.counts[k] > 0).map(([k, name]) => <a href={k === 'open' ? '#/jobs' : `#/jobs?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{name} <span>{s.counts[k].toLocaleString()}</span></a>)}</nav>}</div>
      {i && !text && <About tab={tab} i={i} counts={s.counts} />}
      <Problem>{error}</Problem>
      {skipped && <p class="undo" role="status">Skipped {skipped.company}. <button class="link" onClick={() => { void undo.run('decide', { job_id: skipped.id, say: null }).then((r) => { if (r) setSkipped(null) }) }}>Undo</button></p>}
      {!data || split && !i ? <Loading /> : rows.length === 0 ? <p class="mute">{text ? `Nothing matches "${text}".` : tab === 'open' ? 'Nothing is open yet. Your agent adds jobs as it finds them.' : 'Nothing here.'}</p> : (
        parts.map(({ name, about, rows }) => <section class="jobs-part" key={name} aria-label={name ?? 'Jobs'}>{name && <h2>{name}</h2>}{about && <p class="fine">{about}</p>}
          {rows.some(j => !heldBy(j)) && <ul class="jobs">{rows.filter(j => !heldBy(j)).map(row)}</ul>}
          {byAsk(rows).map(([a, held]) => <div class="one-ask" key={a.id}><div class="ask-head"><div><h3>{a.question.replace(/\?[^?]+$/, '?')}</h3><p class="fine">{held.length === 1 ? 'One job waits' : `${held.length} jobs wait`} on your answer</p></div><a class="button ink" href={`#/jobs/${held[0]!.id}${tail}`} aria-label={`Answer: ${a.question}`}>Answer it</a></div><ul class="jobs">{held.map(row)}</ul></div>)}</section>)
      )}
      {folds && rows.some(still) && <p class="elsewhere"><a href="#/jobs?tab=waiting">{s.counts.waiting.toLocaleString()} more are sent and waiting to hear</a></p>}
      {data && rows.length < data.total && !(folds && rows.some(still)) && <button class="more" onClick={() => { void load<{ rows: Job[] }>(`${path}&offset=${rows.length}`).then(d => setMore([...more, ...d.rows])) }}>Show more ({(data.total - rows.length).toLocaleString()} left)</button>}
      {open !== null && <JobSheet id={open} s={s} onClose={() => go(`/jobs${tail}`)} onOther={n => go(`/jobs/${n}${tail}`)} />}
      {adding && <AddJob s={s} onClose={() => { setAdding(false); if (query.has('add')) go('/jobs') }} />}
    </main>
  )
}

const after = (j: Job): string => { const d = Math.floor(daysSince(j.applied_at!, j.last_at)); return d < 1 ? 'the same day' : `after ${count(d, 'day', 'days')}` }
function Age({ j, now }: { j: Job, now: string }) {
  if (!j.posted) return null
  const { words, old } = ageOf(j.posted, now)
  return <span class={old ? 'age old' : 'age'}>{old ? 'First posted' : 'Posted'} {words} ago</span>
}

function Decide({ j, s, onSkip, onApply, sheet }: { j: Job, s: State, onSkip?: () => void, onApply?: () => void, sheet?: boolean }) {
  const { run, busy, problem } = useAct(), say = (d: 'Apply' | 'Skip' | null) => { void run('decide', { job_id: j.id, say: d }).then((r) => { if (r && d === 'Skip') onSkip?.(); if (r && d === 'Apply') onApply?.() }) }
  const sent = () => { void run('log', { job_id: j.id, kind: 'applied', text: 'You sent it yourself' }) }, self = s.rules.agent_applies === 'never'
  const form = (cls: string) => j.url && /^https?:/.test(j.url) && <a class={cls} href={j.url} target="_blank" rel="noreferrer">Open the form</a>
  const low = underFloor(j, s.rules), full = s.full.find(f => f.job_id === j.id)
  if (j.stage === 'skipped') return <><p class="decide">You're not applying to this one. <button class="link" disabled={busy} onClick={() => say(null)}>Bring it back</button></p><Problem>{problem}</Problem></>
  if (full) return <><p class="low"><b>{full.opens ? `You can apply here from ${byDay(dateKey(full.opens), s.now)}.` : 'You can\'t apply here yet.'}</b> {j.company} takes {count(full.most, full.days ? 'application' : 'open application')} from one person {full.days ? `in ${full.days} days` : 'at a time'}, and you've used {full.most === 1 ? 'it' : full.most === 2 ? 'both' : `all ${full.most}`}.{!full.opens && ' This one can go when they turn one down.'}</p><div class="row decide"><button disabled={busy} onClick={() => say('Skip')}>Skip</button></div><Problem>{problem}</Problem></>
  if (!self && s.to_apply.includes(j.id)) return <><p class="decide" role="status">{s.listening ? 'You said apply. Your agent is on it, and this changes once the employer\'s page says it went in.' : 'You approved this one. Your agent applies the next time it runs.'}{!s.started.includes(j.id) && <> <button class="link" disabled={busy} onClick={() => say(null)}>Undo</button></>}</p><p class="fine">Did it yourself? {form('')} <button class="link" disabled={busy} onClick={sent}>Mark it sent</button></p><Problem>{problem}</Problem></>
  if (j.hand_over) return sheet ? null : <div class="row decide"><a class="button ink" href={`#/jobs/${j.id}`}>Send it</a><button disabled={busy} onClick={() => say('Skip')}>Skip</button></div>
  const first = openAsks(s, j.id)
  if (first.length > 0 && !sheet) return <><p class="first-ask"><b>{first.length === 1 ? 'One answer first:' : `${first.length} answers first:`}</b> {first[0]!.question}</p><div class="row decide"><a class="button ink" href={`#/jobs/${j.id}`}>Answer {first.length === 1 ? 'it' : 'them'}</a><button disabled={busy} onClick={() => say('Skip')}>Skip</button></div><Problem>{problem}</Problem></>
  return <>{low && <p class="low"><b>Under your pay floor.</b> {low}</p>}<div class="row decide" role="group" aria-label={`${j.company}, ${j.role}`}>{self ? <>{form('button ink')}<button disabled={busy} onClick={sent}>I sent it</button></> : <button class="ink" disabled={busy} onClick={() => say('Apply')}>{s.listening ? 'Apply' : 'Approve'}</button>}<button disabled={busy} onClick={() => say('Skip')}>Skip</button></div><Problem>{problem}</Problem></>
}

type Need = { ask: string, have: string | null, must: boolean, fresh?: boolean }
const changed = (j: Job): boolean => j.fit !== null && j.stage === 'saved' && needsOf(j).some(n => n.fresh)
function Verdict({ j, brief }: { j: Job, brief?: boolean }) {
  if (!j.fit && !j.fit_why) return null
  if (changed(j)) return <><p><b>{FIT_NAME[j.fit!]}, before your change.</b> {j.fit_why}</p>{!brief && <p class="fine">Your agent judges it again next time it runs.</p>}</>
  return <p>{j.fit && <b>{FIT_NAME[j.fit]}.</b>} {j.fit_why}</p>
}
function Visa({ j, s, brief }: { j: Job, s: State, brief?: boolean }) {
  const need = s.rules.needs_sponsor
  if (!need || !j.description || j.applied_at) return null
  const w = sponsors(j.description, need)
  if (!w) return <p class="fine">It doesn't say whether they sponsor visas. Ask in your first message.</p>
  return <p class="visa"><b>{w.says === 'yes' ? 'They sponsor visas.' : w.says === 'no' ? 'They won\'t sponsor a visa.' : 'They may sponsor a visa.'}</b>{!brief && <> "{w.line}"</>}</p>
}
function Gaps({ s }: { s: State }) {
  const { run, busy, problem } = useAct(), [open, setOpen] = useState<string | null>(null), shown = s.gaps.filter(g => g.jobs.length > 1).slice(0, 4)
  const say = (g: Gap, have: string | null) => { void run('have_it', { job_id: g.jobs[0]!.id, ask: g.ask, have }).then((r) => { if (r) setOpen(null) }) }
  if (shown.length === 0) return null
  return (
    <section class="gaps" aria-labelledby="gaps"><h2 id="gaps">Do you have {shown.length === 1 ? 'this' : 'these'}?</h2><p class="fine">More than one of the jobs below asks for {shown.length === 1 ? 'it' : 'each of them'}, and nothing you've said covers {shown.length === 1 ? 'it' : 'them'}. Your answer counts for all of them.</p>
      <ul>{shown.map(g => <li key={g.ask}><div><p><b>{g.ask}</b></p><p class="mute">{[...new Set(g.jobs.map(j => j.company))].join(', ')} ({g.jobs.length} jobs)</p></div>
        {open === g.ask ? <form class="row" onSubmit={(e) => { say(g, formData(e).have || 'Yes') }}><input name="have" aria-label={`About yours: ${g.ask}`} placeholder="Anything to add? You can leave it empty" autocomplete="off" /><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => setOpen(null)}>Back</button></form>
          : <div class="row"><button disabled={busy} aria-label={`Yes, I have: ${g.ask}`} onClick={() => setOpen(g.ask)}>Yes</button><button disabled={busy} aria-label={`No, I don't have: ${g.ask}`} onClick={() => say(g, null)}>No</button></div>}</li>)}</ul><Problem>{problem}</Problem></section>
  )
}
function Missing({ j }: { j: Job }) {
  const gaps = needsOf(j).filter(n => n.must && !n.have).map(n => n.ask)
  return j.needs ? <p class={gaps.length ? 'missing' : 'fine'}>{gaps.length ? <><b>Missing:</b> {gaps.join('; ')}. <a href={`#/jobs/${j.id}`} aria-label={`I do have ${gaps.length === 1 ? 'this' : 'some of these'}, for ${j.company}`}>I do have {gaps.length === 1 ? 'this' : 'some of these'}</a></> : 'You have everything they require.'}</p> : null
}

/** What became of a job she said yes to, kept where she pressed. */
function Said({ j, s, onUndo }: { j: Job, s: State, onUndo: () => void }) {
  const { run, busy, problem } = useAct(), went = s.recent.find(e => e.job_id === j.id && e.kind === 'applied'), going = s.to_apply.includes(j.id), seen = useRef(false), [back, setBack] = useState(false)
  if (going) seen.current = true
  useEffect(() => { if (back && !going) onUndo() }, [back, going])
  return (
    <><p class="decide" role="status">{went ? <><b>Applied, {clock(went.at)}.</b> Their page said: "{went.text}"</> : !going && seen.current && !back ? <><b>This one has changed.</b> <a href={`#/jobs/${j.id}`}>See what happened</a></> : s.listening ? <><b>Applying.</b> This changes to Applied once their page says it went in.</> : <><b>Approved.</b> Your agent applies the next time it runs.</>}
      {going && !back && !s.started.includes(j.id) && <> <button class="link" disabled={busy} onClick={() => { void run('decide', { job_id: j.id, say: null }).then((r) => { if (r) setBack(true) }) }}>Undo</button></>}</p><Problem>{problem}</Problem></>
  )
}

export function ToDecide({ s }: { s: State }) {
  const { rows: all, total } = s.to_decide, [skipped, setSkipped] = useState<Job | null>(null), [said, setSaid] = useState<{ j: Job, at: number }[]>([]), undo = useAct()
  const rows = all.filter(j => !said.some(x => x.j.id === j.id))
  for (const { j, at } of said) rows.splice(Math.min(at, rows.length), 0, j)
  if (rows.length === 0 && !skipped) return null
  return (<>
    <Gaps s={s} />
    <section class="to-decide" aria-labelledby="decide"><h2 id="decide">{s.rules.agent_applies === 'never' ? 'Jobs to apply to' : 'Jobs to decide on'}</h2>
      {s.rules.agent_applies === 'never' && s.has_resume && s.hand.length === 0 && <YourFile />}
      {rows.some(changed) && <p class="fine">You've said something new about yourself, so your agent judges these again next time it runs.</p>}
      {skipped && <p class="undo" role="status">Skipped {skipped.company}. <button class="link" onClick={() => { void undo.run('decide', { job_id: skipped.id, say: null }).then((r) => { if (r) setSkipped(null) }) }}>Undo</button></p>}
      <ul>{rows.map((j, at) => <li key={j.id}><h3><a href={`#/jobs/${j.id}`}>{j.company}</a>, {j.role}</h3><p class="mute">{[payFor(j, s.rules), j.place].filter(Boolean).join(', ')}<Age j={j} now={s.now} /></p>{said.some(x => x.j.id === j.id) ? <Said j={j} s={s} onUndo={() => setSaid(said.filter(x => x.j.id !== j.id))} /> : <><Verdict j={j} brief /><Visa j={j} s={s} brief /><Missing j={j} /><Decide j={j} s={s} onSkip={() => setSkipped(j)} onApply={() => setSaid([...said, { j, at }].sort((a, b) => a.at - b.at))} /></>}</li>)}</ul>
      {total > all.length && <p><a href="#/jobs?tab=saved">See all {total.toLocaleString()}</a></p>}</section>
  </>)
}

type Read = { read: boolean, company?: string, role?: string, place?: string, description?: string, url?: string }
function AddJob({ s, onClose }: { s: State, onClose: () => void }) {
  const { run, busy, problem } = useAct(), look = useAct(), [got, setGot] = useState<Read | null>(null), [tried, setTried] = useState('')
  const read = (url: string) => { const u = url.trim(); if (!/^https?:\/\/\S+$/.test(u) || u === tried) return; setTried(u); void look.run('read_link', { url: u }).then((r) => { if (r) setGot(r as Read) }) }
  const v = got?.read ? got : null
  return <Sheet title="Add a job" sub={s.listening ? 'Your agent reads it as soon as you add it, and says how well it fits.' : 'Your agent reads it when you next talk to it, and says how well it fits.'} onClose={onClose}><form key={v ? 'read' : 'blank'} onSubmit={(e) => { void run('add_job', filled(formData(e))).then((r) => { if (r) { onClose(); go(`/jobs/${(r as { job: Job }).job.id}`) } }) }}>
    <Field label="Link to it" name="url" type="url" defaultValue={v?.url ?? tried} onPaste={(e) => { const t = e.clipboardData?.getData('text') ?? ''; setTimeout(() => read(t), 0) }} onBlur={e => read(e.currentTarget.value)} hint={look.busy ? 'Reading it…' : v ? 'Read from the company\'s own job board. Check it over.' : got ? 'This one can\'t be read from here. Fill in the rest yourself.' : 'For a Greenhouse, Lever, Ashby or Workable posting, the rest fills itself in.'} /><Problem>{look.problem}</Problem>
    <Field label="Company" name="company" required defaultValue={v?.company} /><Field label="Role" name="role" required defaultValue={v?.role} /><Area label="The posting" name="description" rows={8} defaultValue={v?.description} hint="Copy all of it and paste it here. The pay is picked out for you" /><div class="pair"><Field label="Where the job is" name="place" defaultValue={v?.place} /><Field label="Where you found it" name="source" /></div><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Add it</button></div></form></Sheet>
}

const SAY: Record<string, string> = { saved: 'Saved', applied: 'Applied', receipt: 'They confirmed they got it', reply: 'They wrote', answered: 'Answered', follow_up: 'Nudged them', interviewed: 'Interview', offer: 'Offer', accepted: 'Accepted', rejected: 'They said no', withdrawn: 'Pulled out', closed: 'Posting closed', skipped: 'Skipped', note: 'Note', booked: 'Booked', moved: 'Moved', cancelled: 'Cancelled', missed: 'Missed' }
const BY: Record<string, string> = { you: 'you', agent: 'your agent', calendar: 'your calendar', import: 'import' }

const LOGGED = new Set<string>(['applied', 'receipt', 'reply', 'answered', 'follow_up', 'interviewed', 'offer', 'accepted', 'rejected', 'withdrawn', 'closed', 'skipped', 'note'])

function Mistake({ j, others, onJoined, onGone }: { j: Job, others: Job[], onJoined: (id: number) => void, onGone: () => void }) {
  const { run, busy, problem } = useAct(), [sure, setSure] = useState(false), twins = others.filter(o => !j.url || !o.url)
  return (
    <details class="mistake"><summary>Here twice, or by mistake?</summary>
      {twins.length > 0 && <><p>If it's the same job as one of these, they become one, and nothing written on either is lost.</p><ul class="then">{twins.map(o => <li><span>{o.role}, {STAGE_NAME[o.stage].toLowerCase()}</span><button class="link" disabled={busy} onClick={() => { void run('join', { id: j.id, keep: o.id }).then((r) => { if (r) onJoined(o.id) }) }}>Same job</button></li>)}</ul></>}
      {sure ? <><p><b>{j.applied_at ? 'You applied to this one. Removing it takes it out of your numbers, and your agent could apply there again.' : 'Everything written here goes with it.'}</b> This can't be undone.</p><div class="row"><button class="ink" disabled={busy} onClick={() => { void run('remove_job', { id: j.id }).then((r) => { if (r) onGone() }) }}>Remove it for good</button><button class="plain" onClick={() => setSure(false)}>Keep it</button></div></> : <div class="row"><button onClick={() => setSure(true)}>Remove this job</button></div>}
      <Problem>{problem}</Problem>
    </details>
  )
}
export function JobSheet({ id, s, onClose, onOther }: { id: number, s: State, onClose: () => void, onOther: (id: number) => void }) {
  const { data, error } = useData<{ job: Job, catches: string[], events: HuntEvent[], meetings: Meeting[], others: Job[] }>(`/api/jobs/${id}`), [mode, setMode] = useState<'read' | 'log' | 'book'>('read'), [kind, setKind] = useState('note'), [sure, setSure] = useState<number | null>(null), [done, setDone] = useState<Done[]>([]), { run, busy, problem } = useAct()
  if (error) return <Sheet title="Not found" onClose={onClose}><Problem>{error}</Problem></Sheet>
  if (!data || data.job.id !== id) return null
  const { job: j, events, others } = data, now = s.now, open = s.asks.filter(a => a.kind === 'question' && a.jobs.some(x => x.id === id)), tasks = s.tasks.filter(t => t.job.id === id && t.notes)
  if (mode === 'book') return <NewMeeting job={j} onClose={() => setMode('read')} />
  const talks = j.notes !== null || ((j.stage === 'talking' || j.stage === 'interviewing') && !data.meetings.some(m => m.state === 'booked' && m.ends > now)), facts = [payFor(j, s.rules), j.place, j.source && `found on ${j.source}`].filter(Boolean).join(', ')
  return (
    <Sheet title={j.company} sub={j.role} onClose={onClose}>
      <p><span class={`tag s-${j.stage}`}>{STAGE_NAME[j.stage]}</span> {facts}{!j.applied_at && <Age j={j} now={s.now} />}</p>
      {j.hear_by && <p><b>They said you'd hear by {byDay(j.hear_by, s.now)}.</b></p>}
      {j.wait_until && !j.applied_at && <p><b>Set aside until {byDay(j.wait_until, s.now)}:</b> {j.wait_why}</p>}
      {open.length + done.length > 0 && <ul class="waiting">{done.filter(d => !open.some(a => a.id === d.id)).map(d => <Answered key={d.id} d={d} onUndo={() => setDone(done.filter(x => x.id !== d.id))} />)}{open.map(a => <AskCard key={a.id} a={a} now={now} here onDone={d => setDone([...done.filter(x => x.id !== d.id), d])} />)}</ul>}
      {j.hand_over && j.stage === 'saved' && <Hand j={j} wait={s.stopped.length > 0} file={s.has_resume} s={s} />}
      {j.stage === 'offer' && <ul class="waiting"><OfferCard j={j} s={s} here /></ul>}
      {tasks.map(t => <section class="talks" key={`t${t.id}`}><h3>Your notes for: {t.what}</h3><Notes id={t.id} act="note_task" text={t.notes} /><div class="row">{t.link && /^https?:/.test(t.link) && <a class="button ink" href={t.link} target="_blank" rel="noreferrer">Open it</a>}<a class="button plain" href={`#/?task=${t.id}`}>See it on Today</a></div></section>)}
      {talks && j.stage !== 'offer' && j.stage !== 'accepted' && <section class="talks"><h3>Your notes for talking to them</h3><Notes id={id} act="note_job" text={j.notes} quiet={tasks.length > 0} /></section>}
      <Verdict j={j} />
      {j.stage === 'saved' && j.fit === null && events.some(e => e.kind === 'saved' && e.who === 'you') && <p class="fine" role="status">{s.listening ? 'Your agent has this one to read. How well it fits shows here once it has.' : 'Your agent reads this one when you next talk to it, and says how well it fits.'}</p>}
      <Visa j={j} s={s} />
      <Match j={j} />
      <Told j={j} open />
      {data.catches.length > 0 && <div class="catches"><h3>In their words</h3><ul>{data.catches.map(c => <li>{c}</li>)}</ul></div>}
      {(j.stage === 'saved' || (j.stage === 'skipped' && !j.applied_at)) && <Decide j={j} s={s} sheet />}
      <div class="row">{j.url && <a class="button quiet" href={j.url} target="_blank" rel="noreferrer">See the posting</a>}<button onClick={() => setMode(mode === 'log' ? 'read' : 'log')}>Write something down</button><button onClick={() => setMode('book')}>Book a meeting</button></div>
      {mode === 'log' && <form class="inset" onSubmit={(e) => { const d = formData(e); void (kind === 'task' ? run('add_task', { job_id: id, what: d.text, ...filled({ due: d.due!, link: d.link! }) }) : run('log', { job_id: id, kind: d.kind, text: d.text, ...(d.kind === 'reply' ? { needs_reply: d.waiting === 'on' } : {}), ...filled({ asked: d.asked ?? '', hear_by: d.hear_by ?? '', at: d.at ?? '' }) })).then((r) => { if (r) setMode('read') }) }}>
        <Pick label="What happened" name="kind" value={kind} onChange={e => setKind(e.currentTarget.value)} options={[['note', 'Just a note'], ...(j.applied_at ? [] : [['applied', j.stage === 'saved' ? 'I applied' : 'The day I applied']] as [string, string][]), ['reply', 'They wrote to me'], ...(j.applied_at ? [['task', 'They want me to do something']] as [string, string][] : []), ['answered', 'I answered them'], ['interviewed', 'We talked'], ['offer', 'They made an offer'], ...(j.stage === 'offer' ? [['accepted', 'I took the job']] as [string, string][] : []), ['rejected', 'They said no'], ['withdrawn', 'I pulled out'], ['closed', 'The posting is gone']]} />
        <Area label={kind === 'task' ? 'What they want' : 'In a line or two'} name="text" required rows={2} />{kind === 'applied' && <Field label="The day you sent it" name="at" type="date" hint="Leave it empty for today." />}{kind === 'reply' && <label class="tick"><input type="checkbox" name="waiting" defaultChecked /> They're waiting for an answer</label>}{kind === 'interviewed' && <Area label="What did they ask?" name="asked" rows={3} hint="One on each line. Say if one was hard." />}{(kind === 'interviewed' || kind === 'reply') && <Field label="When did they say you'd hear?" name="hear_by" type="date" hint="If they said." />}{kind === 'task' && <div class="pair"><Field label="Due" name="due" type="datetime-local" /><Field label="Link to it" name="link" type="url" /></div>}<Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button></div></form>}
      <h3>The story so far</h3>
      <ol class="story">{[...events].reverse().map(e => <li class={`k-${e.kind}`}><p><b>{SAY[e.kind]}</b>{e.person && `, ${e.person}`}{e.needs_reply === 1 && !e.answered_at && <span class="tag you">waiting {since(e.at, now)}</span>}</p>{e.text && !(e.kind === 'saved' && (e.text === j.fit_why || e.text === 'Saved')) && <p>{without(e.text, j.company)}</p>}<p class="fine">{[shortDay(e.at), timeKnown(e.at)].filter(Boolean).join(', ')}, written down by {BY[e.who] ?? e.who}{LOGGED.has(e.kind) && <> <button class="link" disabled={busy} onClick={() => setSure(sure === e.id ? null : e.id)}>That's wrong</button></>}</p>{sure === e.id && <form class="reword" onSubmit={(x) => { void run('reword', { id: e.id, text: formData(x).text }).then((r) => { if (r) setSure(null) }) }}><Area label="What it should say" name="text" defaultValue={e.text} required rows={Math.min(8, 1 + Math.ceil(e.text.length / 60))} /><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" disabled={busy} onClick={() => { void run('take_back', { id: e.id }).then((r) => { if (r) setSure(null) }) }}>It never happened</button><button type="button" class="plain" onClick={() => setSure(null)}>Back</button></div></form>}</li>)}</ol>{mode === 'read' && <Problem>{problem}</Problem>}
      {others.length > 0 && <><h3>Also at {j.company}</h3><ul class="then">{others.map(o => <li><button class="link" onClick={() => onOther(o.id)}>{o.role}</button><span>{STAGE_NAME[o.stage]}</span></li>)}</ul></>}
      {j.description && <details><summary>The posting, as it was when it was saved</summary><div class="posting">{j.description}</div></details>}
      <p class="fine">{count(events.length, 'entry', 'entries')}. Job #{j.id}, if you want to tell your agent about it.</p>
      <Mistake key={id} j={j} others={others} onJoined={onOther} onGone={onClose} />
    </Sheet>
  )
}
export type { Stage }
