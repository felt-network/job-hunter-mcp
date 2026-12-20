import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { atStake, atTime, byDay, clock, count, dateKey, daysSince, dayWord, go, type Insights, type Job, lower, shortDay, since, type State, timeKnown, useAct, useData, without, worth, cv } from './lib.ts'
import { atLength, isRecorded } from '../src/text.ts'
import { anyTime, Doubt, type Kept, KeptFree, MeetingSheet, Notes, Practice, Prep, TheyAsk, Where, Trip } from './meeting.tsx'
import { Area, Copy, Field, formData, Problem } from './ui.tsx'
import { ClaimCard } from './log.tsx'
import { Answered, AskCard, type Done, Gone, isQuick, tooSlow } from './ask.tsx'
import { Hand } from './match.tsx'
import { JobSheet, ToDecide } from './jobs.tsx'
import type { ByText } from '../src/hunt.ts'
import { offerOf } from '../src/offer.ts'
import { type Change, claimMoved, wordByWord } from '../src/changes.ts'
import { Wish, wishing } from './wish.tsx'
import { OfferCard, Took } from './offer.tsx'

function ReplyCard({ a, s, onDone }: { a: State['asks'][number], s: State, onDone: (d: Done) => void }) {
  const { run, busy, problem } = useAct(), [words, setWords] = useState(a.draft!), job = a.jobs[0]!, owed = s.owed.find(o => o.job.id === job.id), mine = s.rules.agent_replies === 'never', mail = /[^\s<>]+@[^\s<>]+/.exec(`${a.to_whom ?? ''} ${owed?.person ?? ''}`)?.[0]
  const sent = () => { void run('sent_it', { id: a.id, words }) }
  useEffect(() => setWords(a.draft!), [a.draft])
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { const t = box.current!, fit = () => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 4}px` }; fit(); addEventListener('resize', fit); void document.fonts.ready.then(fit); return () => removeEventListener('resize', fit) }, [words])
  return (
    <li class="ask reply">
      <h3>{mine ? a.question.replace(/\?$/, '') : a.question}</h3>
      {owed && <><p class="fine">{a.to_whom} wrote {since(owed.at, s.now) === 'just now' ? 'just now' : `${since(owed.at, s.now)} ago`}</p><blockquote>{owed.text}</blockquote></>}
      <form onSubmit={(e) => { e.preventDefault(); if (mine) sent(); else void run('answer_ask', { id: a.id, answer: words }).then((r) => { if (r) onDone({ id: a.id, question: a.question, answer: words, reply: { job, to: a.to_whom ?? job.company } }) }) }}>
        <label for={`r${a.id}`}>Your reply. Change anything you like.</label>
        <textarea ref={box} id={`r${a.id}`} rows={3} value={words} onInput={e => setWords(e.currentTarget.value)} required />
        {mine
          ? <div class="row">{mail && <a class="button ink" href={`mailto:${mail}?body=${encodeURIComponent(words)}`}>Email it</a>}<Copy text={words} label="Copy it" kind={mail ? 'small' : 'ink'} /><button disabled={busy}>I sent it</button><a class="button plain" href={`#/jobs/${job.id}`}>See the job</a></div>
          : <div class="row"><button class="ink" disabled={busy}>{s.listening ? 'Send it' : 'Approve it'}</button><button type="button" disabled={busy} onClick={() => { void run('drop_ask', { id: a.id }) }}>Don't send</button><a class="button plain" href={`#/jobs/${job.id}`}>See the job</a></div>}
        <p class="fine">{mine ? <button type="button" class="link" disabled={busy} onClick={() => { void run('drop_ask', { id: a.id }) }}>Not sending this</button> : <button type="button" class="link" disabled={busy} onClick={sent}>I sent it myself</button>}</p>
      </form>
      <Problem>{problem}</Problem>
    </li>
  )
}

const dueText = (t: State['tasks'][number], now: string): string => (t.due === null ? 'They didn\'t give a deadline.' : `${t.due < now ? 'Was due' : 'Due'} ${lower(dayWord(t.due, now))} at ${clock(t.due)}${t.minutes ? `. About ${t.minutes >= 60 && t.minutes % 30 === 0 ? count(t.minutes / 60, 'hour') : `${t.minutes} minutes`}` : ''}.${!t.minutes && isRecorded(t.what) ? ' They don\'t say how long it takes.' : ''}`)
function TaskCard({ t, now, onDone }: { t: State['tasks'][number], now: string, onDone: (t: State['tasks'][number]) => void }) {
  const { run, busy, problem } = useAct(), settle = (how: 'done' | 'dropped') => { void run('settle_task', { id: t.id, how }).then((r) => { if (r) onDone(t) }) }
  const close = t.due !== null && Date.parse(t.due) - Date.parse(now) < 48 * 3_600_000, me = useRef<HTMLLIElement>(null), sent = new URLSearchParams(location.hash.split('?')[1] ?? '').get('task') === String(t.id)
  useEffect(() => { if (sent) setTimeout(() => me.current?.scrollIntoView({ block: 'start' }), 300) }, [])
  return (
    <li class="ask" id={`task${t.id}`} ref={me}>
      <h3>{t.what}<span class="co">, for {t.job.company}</span></h3>
      <p>{close ? <b>{dueText(t, now)}</b> : dueText(t, now)}</p>
      {t.notes && <details class="notes" open={sent}><summary>Your notes for it</summary><Notes id={t.id} act="note_task" text={t.notes} />{isRecorded(t.what) && <Practice what={`my ${t.job.company} interview`} />}<TheyAsk id={t.job.id} /></details>}
      <div class="row">{t.link && /^https?:/.test(t.link) && <a class="button ink" href={t.link} target="_blank" rel="noreferrer">Open it</a>}<button disabled={busy} onClick={() => settle('done')}>I did it</button><a class="button plain" href={`#/jobs/${t.job.id}`}>See the job</a></div>
      <Problem>{problem}</Problem>
      <p class="fine"><button class="link" disabled={busy} onClick={() => settle('dropped')}>Not doing this</button></p>
    </li>
  )
}
function Settled({ t, onUndo }: { t: State['tasks'][number], onUndo: () => void }) {
  const { run, busy, problem } = useAct()
  return <li class="done" role="status"><p>{t.what}, for {t.job.company}. <b>Off your list</b></p><button class="link" disabled={busy} onClick={() => { void run('settle_task', { id: t.id, how: 'open' }).then((r) => { if (r) onUndo() }) }}>Undo</button><Problem>{problem}</Problem></li>
}

function Passed({ j, how, onUndo }: { j: Job, how: 'sent' | 'passed', onUndo: () => void }) {
  const { run, busy, problem } = useAct(), to = j.by_text && (JSON.parse(j.by_text) as ByText).name, line = useRef<HTMLLIElement>(null)
  useEffect(() => { line.current!.scrollIntoView({ block: 'center' }) }, [])
  return <li class="done" role="status" ref={line}><p>{how === 'sent' ? <><b>You applied to {j.company}.</b> When {to ?? 'they'} {to ? 'answers' : 'answer'}, tell your agent, or add it on <a href={`#/jobs/${j.id}`}>the job's page</a>.</> : <>{j.role}, at {j.company}. <b>Not applying</b></>}</p><button class="link tall" disabled={busy} onClick={() => { void (how === 'sent' ? run('text_unsent', { id: j.id }) : run('decide', { job_id: j.id, say: null })).then((r) => { if (r) onUndo() }) }}>Undo</button><Problem>{problem}</Problem></li>
}

function HowDidItGo({ m }: { m: State['unfinished'][number] }) {
  const { run, busy, problem } = useAct(), [talked, setTalked] = useState(false)
  return (
    <li class="ask">
      <h3>{m.title}: {talked ? 'how did it go?' : 'did it happen?'}</h3>
      <p>{shortDay(m.starts)} at {clock(m.starts)}.{talked && ' Write down what they asked while you remember it. Your notes for the next interview are made from it.'}</p>
      {talked ? <form class="went" onSubmit={(e) => { const d = formData(e); void run('finish_meeting', { id: m.id, how: 'done', text: d.text, asked: d.asked, hear_by: d.hear_by }) }}>
        <Area label="What did they ask?" name="asked" rows={4} hint="One on each line. Say if one was hard." /><Field label="How did it go?" name="text" autocomplete="off" /><Field label="When did they say you'd hear?" name="hear_by" type="date" hint="If they said. Nobody is nudged before then." />
        <div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" disabled={busy} onClick={() => setTalked(false)}>Back</button></div>
      </form> : <div class="row"><button disabled={busy} onClick={() => setTalked(true)}>Yes, it did</button><button disabled={busy} onClick={() => { void run('finish_meeting', { id: m.id, how: 'missed', text: '' }) }}>It didn't happen</button></div>}
      <Problem>{problem}</Problem>
    </li>
  )
}

function Late({ o, s }: { o: State['owed'][number], s: State }) {
  const { run, busy, problem } = useAct(), given = s.to_send.find(r => r.job.id === o.job.id)
  if (given) return <Gone quiet d={{ id: given.id, question: given.question, answer: given.answer!, reply: { job: given.job, to: given.to_whom ?? given.job.company } }} s={s} onUndo={() => undefined} />
  return (
    <li class="ask">
      <h3>{whoAt(o.person, o.job.company)} has been waiting {since(o.at, s.now)}.</h3>
      <p>{o.text}</p>
      <div class="row"><button class="ink" disabled={busy} onClick={() => { void run('log', { job_id: o.job.id, kind: 'answered', text: 'You answered them' }) }}>I've answered</button><a class="button plain" href={`#/jobs/${o.job.id}`}>See the job</a></div>
      <Problem>{problem}</Problem>
      <p class="fine">{s.rules.agent_replies !== 'itself' ? 'Your agent hasn\'t shown you a reply yet. Ask it to write one, or answer them yourself.' : 'Or ask your agent to write back. This goes away once it has.'}</p>
    </li>
  )
}

const zoneName = (zone: string): string => new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName')!.value.toLowerCase().replace(/^./, c => c.toUpperCase())
function ZoneDoubt({ place, zone, s }: { place: string, zone: string, s: State }) {
  const { run, busy, problem } = useAct(), say = (time_zone: string) => { void run('rules', { time_zone }) }
  return <li class="ask"><h3>Which time do you keep?</h3><p>You live in {place}, but your times are set to {zoneName(s.rules.time_zone)}. Every time here, and every time offered to someone, goes by this.</p><div class="row"><button disabled={busy} onClick={() => say(zone)}>{zoneName(zone)}</button><button disabled={busy} onClick={() => say(s.rules.time_zone)}>{zoneName(s.rules.time_zone)}</button><a class="button plain" href="#/setup/rules">Another</a></div><Problem>{problem}</Problem></li>
}

function NewResume({ n }: { n: NonNullable<State['next_resume']> }) {
  const { run, busy, problem } = useAct(), say = (use: boolean) => { void run('settle_resume', { use }) }, small = n.changes.filter(c => c.was && c.now && !claimMoved(c))
  const part = (name: string, of: Change[]) => of.length > 0 && <>{name && <h4>{name}</h4>}<ul>{of.map(c => <li>{c.was && c.now ? wordByWord(c.was, c.now).map((p, i) => <>{i > 0 && ' '}{p.how === 'same' ? p.text : p.how === 'out' ? <del>{p.text}</del> : <ins>{p.text}</ins>}</>) : c.now ?? c.was}</li>)}</ul></>
  return (
    <li class="ask"><h3>Your agent changed your {cv()}. Use the new one?</h3><p>{n.why}</p>
      <details class="notes"><summary>See what changed, {count(n.changes.length, 'line')}</summary><div class="changes">
        {part('Taken out', n.changes.filter(c => !c.now))}{part('Added', n.changes.filter(c => !c.was))}{part('Says it differently', n.changes.filter(claimMoved))}
        {small.length > 0 && <details><summary>Smaller rewording, {count(small.length, 'line')}</summary>{part('', small)}</details>}</div></details>
      <details class="notes"><summary>Read the whole new one</summary><div class="posting">{n.text}</div></details>
      <div class="row"><button disabled={busy} onClick={() => say(true)}>Use the new one</button><button disabled={busy} onClick={() => say(false)}>Keep mine</button></div><Problem>{problem}</Problem></li>
  )
}

function Unsettled({ s }: { s: State }) {
  const { run, busy, problem } = useAct(), say = (id: number, how: string) => { void run('settle_reply', { id, how }) }, one = s.unsettled.length === 1
  return (
    <li class="ask"><h3>{one ? `Did you answer ${s.unsettled[0]!.job.company}?` : 'Did you answer these people?'}</h3><p>They wrote last, and nothing here says anyone wrote back.</p>
      <ul class="unsettled">{s.unsettled.slice(0, 3).map(e => <li key={e.id}><p><a href={`#/jobs/${e.job.id}`}>{e.job.company}</a> <span class="mute">{since(e.at, s.now)} ago</span></p><p>{e.person && `${e.person}: `}{e.text}</p><div class="row"><button disabled={busy} onClick={() => say(e.id, 'answered')}>I answered</button><button disabled={busy} onClick={() => say(e.id, 'waiting')}>Not yet</button><button class="plain" disabled={busy} onClick={() => say(e.id, 'nothing')}>No need</button></div></li>)}</ul>
      {s.unsettled.length > 3 && <p class="fine">Then {s.unsettled.length - 3} more.</p>}<Problem>{problem}</Problem></li>
  )
}

const VERB: Record<string, string> = { saved: 'Saved', applied: 'Applied', receipt: 'Receipt', reply: 'Reply', answered: 'Answered', follow_up: 'Nudged', interviewed: 'Interviewed', offer: 'Offer', accepted: 'Accepted', rejected: 'Said no', withdrawn: 'Pulled out', closed: 'Closed', skipped: 'Skipped', note: 'Note', booked: 'Booked', moved: 'Moved', cancelled: 'Cancelled', missed: 'Missed' }

const isQuiet = (e: State['recent'][number]) => e.kind === 'saved' || e.kind === 'applied' || e.kind === 'skipped' || e.kind === 'closed' || (e.kind === 'rejected' && e.got_to === 'form')
function Together({ list, kind, gone }: { list: State['recent'], kind: string, gone: Set<number | null> }) {
  const jobs = new Map<string | null, Set<number | null>>(); for (const e of list) jobs.set(e.company, (jobs.get(e.company) ?? new Set()).add(e.job_id))
  const twice = new Set([...jobs].filter(([, ids]) => ids.size > 1).map(([c]) => c)), [all, setAll] = useState(false), sent = kind === 'saved' ? gone : new Set<number | null>(), each = [...new Map(list.filter(e => isQuiet(e) && e.kind === kind && e.company && !sent.has(e.job_id)).map(e => [twice.has(e.company) ? e.job_id : e.company, e])).values()], shown = all ? each : each.slice(0, 6)
  return each.length === 0 ? null : <li class={`k-${kind}`}><span class="verb">{VERB[kind]}</span><span>{shown.map((e, i) => <>{i > 0 && ', '}<a href={`#/jobs/${e.job_id}`}>{e.company}</a>{twice.has(e.company) && e.role && <span class="mute"> ({e.role.length > 44 ? `${e.role.slice(0, 43).trimEnd()}…` : e.role})</span>}</>)}{each.length > shown.length && <> <button class="link" onClick={() => setAll(true)}>and {each.length - shown.length} more</button></>}</span></li>
}
function Feed({ s }: { s: State }) {
  const days = new Map<string, State['recent']>(), gone = new Set(s.recent.filter(e => e.kind === 'applied' || e.kind === 'skipped').map(e => e.job_id))
  for (const e of s.recent) { const d = dayWord(e.at, s.now); const l = days.get(d); if (l) l.push(e); else days.set(d, [e]) }
  if (days.size === 0) return null
  return (
    <details class="happened">
      <summary>What's been happening</summary>
      {[...days].slice(0, 4).map(([d, list]) => (
        <div class="feed-day"><h3>{d}</h3><ul class="feed">{list.filter(e => !isQuiet(e)).slice(0, 12).map(e => <li class={`k-${e.kind}`}><span class="verb">{VERB[e.kind]}</span><span>{e.company && <a href={`#/jobs/${e.job_id}`}>{e.company}</a>} <span class="mute">{without(e.text, e.company)}</span></span><time dateTime={e.at}>{timeKnown(e.at)}</time></li>)}{['applied', 'saved', 'rejected', 'closed', 'skipped'].map(k => <Together key={k} list={list} kind={k} gone={gone} />)}</ul></div>
      ))}
    </details>
  )
}

const AWAY = 20 * 60_000, OLD_NEWS = 86_400_000, SEEN = 'job-hunter-seen'
type Seen = { at: number, from: number }
function useLastLook(): number | null {
  const [from, setFrom] = useState<number | null>(null)
  useEffect(() => {
    const here = () => {
      const now = Date.now()
      let was: Seen | null = null
      try { was = JSON.parse(localStorage.getItem(SEEN) ?? 'null') as Seen | null } catch { was = null }
      const next: Seen = was === null ? { at: now, from: 0 } : { at: now, from: now - was.at > AWAY ? was.at : was.from }
      try { localStorage.setItem(SEEN, JSON.stringify(next)) } catch { return }
      setFrom(next.from)
    }
    let last = 0
    const moved = () => { if (Date.now() - last > 30_000) { last = Date.now(); here() } }
    moved()
    for (const k of ['pointermove', 'pointerdown', 'keydown', 'scroll'] as const) addEventListener(k, moved, { passive: true })
    return () => { for (const k of ['pointermove', 'pointerdown', 'keydown', 'scroll'] as const) removeEventListener(k, moved) }
  }, [])
  return from
}
const NEWS: [string[], (who: ComponentChildren) => ComponentChildren][] = [
  [['offer'], who => <>Offer from {who}.</>], [['reply'], who => <>{who} got back to you.</>], [['cancelled'], who => <>Called off: {who}.</>],
  [['rejected'], who => <>{who} said no.</>], [['applied'], who => <>Applied to {who}.</>],
]
function TakenOff({ s }: { s: State }) {
  const { run, busy } = useAct()
  return s.taken_off.length === 0 ? null : <div class="doubt"><p><b>Taken off your list.</b> You don't need to send {s.taken_off.length === 1 ? 'this one' : 'these'}.</p>{s.taken_off.map(t => <p key={t.job_id}><a href={`#/jobs/${t.job_id}`}>{t.company}</a>, {t.role}. {t.why}</p>)}<p><button class="link" disabled={busy} onClick={() => { void run('saw_taken_off', {}) }}>OK</button></p></div>
}
function News({ s }: { s: State }) {
  const from = useLastLook()
  if (from === null) return null
  const start = from || Date.parse(s.now) - 86_400_000, fresh = s.recent.filter(e => e.who !== 'you' && !(e.kind === 'applied' && s.rules.agent_applies === 'never') && e.company && Date.parse(e.logged_at) > start && Date.parse(e.at) > start - OLD_NEWS), at = new Date(start).toISOString()
  const lines = NEWS.map(([kinds, say]) => {
    const each = [...new Map(fresh.filter(e => kinds.includes(e.kind)).map(e => [e.company, e])).values()], shown = each.slice(0, each.length > 4 ? 3 : 4), more = each.length - shown.length
    if (each.length > 3 && (kinds[0] === 'rejected' || kinds[0] === 'applied')) return <span>{kinds[0] === 'applied' ? `Applied to ${each.length} companies.` : `${each.length} said no.`} </span>
    return each.length === 0 ? null : <span>{say(<>{shown.map((e, i) => <>{i > 0 && (i === shown.length - 1 && more === 0 ? ' and ' : ', ')}<a href={`#/jobs/${e.job_id}`}>{e.company}</a></>)}{more > 0 && ` and ${more} more`}</>)} </span>
  }).filter(Boolean)
  return lines.length === 0 ? null : <p class="news"><span class="mute">{from ? `Since you were here ${lower(dayWord(at, s.now))} at ${clock(at)}:` : 'In the last day:'}</span> {lines}</p>
}

const SILENT = 10
function InPlay({ s }: { s: State }) {
  const talking = useData<{ rows: Job[], total: number }>('/api/jobs?tab=talking'), meeting = useData<{ rows: Job[], total: number }>('/api/jobs?tab=interviewing'), offer = useData<{ rows: Job[], total: number }>('/api/jobs?tab=offer')
  if (!talking.data || !meeting.data || !offer.data) return null
  const owed = new Map(s.owed.map(o => [o.job.id, o])), asked = new Set(s.unsettled.map(e => e.job.id)), going = new Set(s.to_send.map(r => r.job.id)), next = new Map([...s.meetings].reverse().filter(m => m.job_id).map(m => [m.job_id, m])), task = new Map([...s.tasks].reverse().map(t => [t.job.id, t]))
  const turn = (j: Job) => (owed.has(j.id) || task.has(j.id) ? 0 : next.has(j.id) ? 1 : 2), soonest = (j: Job) => owed.get(j.id)?.at ?? task.get(j.id)?.due ?? next.get(j.id)?.starts ?? ''
  const all = [...offer.data.rows, ...meeting.data.rows, ...talking.data.rows].sort((a, b) => turn(a) - turn(b) || soonest(a).localeCompare(soonest(b)) || b.last_at.localeCompare(a.last_at))
  const silent = all.filter(j => turn(j) === 2 && !going.has(j.id) && !asked.has(j.id) && (j.hear_by ? j.hear_by < dateKey(s.now) : daysSince(j.last_at, s.now) >= SILENT)), above = new Set([...s.tasks.map(t => t.job.id), ...s.meetings.slice(0, 7).map(m => m.job_id)]), rows = all.filter(j => !silent.includes(j) && !(above.has(j.id) && !owed.has(j.id)))
  if (rows.length + silent.length === 0) return null
  const where = (j: Job) => {
    const o = owed.get(j.id), m = next.get(j.id), t = task.get(j.id)
    if (going.has(j.id)) return <span class="mute">{s.to_send.some(r => r.job.id === j.id && r.unsure) ? 'Checking whether your reply went' : s.listening ? 'Sending your reply' : 'Approved, not sent yet'}</span>
    if (o) return <b>Waiting on us for {since(o.at, s.now)}</b>
    if (t) return <b>{t.due ? `Yours, ${t.due < s.now ? 'was due' : 'due'} ${lower(dayWord(t.due, s.now))}` : 'Yours to do'}</b>
    if (m) return <span class="tag meet">{dayWord(m.starts, s.now)} {atTime(m)}</span>
    if (asked.has(j.id)) return <b>They wrote last, {since(j.last_at, s.now)} ago</b>
    if (j.hear_by) return <span class="mute">You should hear by {byDay(j.hear_by, s.now)}</span>
    return <span class="mute">Their turn{j.last_at !== j.added_at && `, ${since(j.last_at, s.now)}`}</span>
  }
  return (
    <section class="play" aria-labelledby="play">
      <h2 id="play">{rows.length + silent.length < all.length ? 'Others you\'re talking to' : 'Who you\'re talking to'}</h2>
      {rows.length > 0 && <table class="board"><thead><tr><th scope="col">Company</th><th scope="col">Role</th><th scope="col">Where it is</th></tr></thead><tbody>
        {rows.slice(0, 12).map(j => <tr key={j.id}><th scope="row"><a href={`#/jobs/${j.id}`}>{j.company}</a></th><td>{j.role}</td><td>{where(j)}</td></tr>)}
      </tbody></table>}
      {rows.length > 12 && <p class="fine"><a href="#/jobs?tab=talking">{count(rows.length - 12, 'more conversation')}</a></p>}
      {silent.length > 0 && <Silent rows={silent} s={s} />}
    </section>
  )
}

function Silent({ rows, s }: { rows: Job[], s: State }) {
  const { run, busy, problem } = useAct(), shows = s.rules.agent_replies !== 'itself'
  return (
    <div class="silent"><h3>Gone silent on you</h3>
      <ul class="then">{rows.map(j => <li key={j.id}><span><a href={`#/jobs/${j.id}`}>{j.company}</a> <span class="mute">{j.hear_by ? `said you'd hear by ${byDay(j.hear_by, s.now)}` : since(j.last_at, s.now)}</span></span>
        {s.to_nudge.includes(j.id) ? <span role="status">{shows ? 'You\'ll see it first.' : 'Your agent will.'} <button class="link" disabled={busy} onClick={() => { void run('nudge', { job_id: j.id, on: false }) }}>Undo</button></span> : <button class="link" disabled={busy} aria-label={`Nudge ${j.company}`} onClick={() => { void run('nudge', { job_id: j.id, on: true }) }}>Nudge</button>}</li>)}</ul><Problem>{problem}</Problem></div>
  )
}

function Held({ s }: { s: State }) {
  const [open, setOpen] = useState<Kept[] | null>(null)
  const who = new Map<string, Kept[]>()
  for (const h of [...s.holds, ...s.offers]) { const k = [h.person, h.company && h.person.includes(h.company) ? null : h.company].filter(Boolean).join(', '); who.set(k, [...who.get(k) ?? [], h]) }
  if (who.size === 0) return null
  return (
    <section aria-labelledby="held"><h2 id="held">Times offered, not booked yet</h2><p class="fine">Your agent books it when they write back. If they told you another way, press the time.</p>
      <ul class="then held">{[...who].map(([k, all]) => { const exact = all.filter(h => !h.loose), loose = anyTime(all.filter(h => h.loose), s.now); return (
        <li key={k}><span>{k}{[...s.to_send, ...s.owed].some(a => a.job.id === all[0]!.job_id) && <span class="mute">, not sent yet</span>}{loose.map(([l, words]) => <button class="link loose" key={l[0]!.id} onClick={() => setOpen(l)}>{exact.length ? `or ${words}` : `A${words.slice(1)}`}</button>)}{all.some(h => h.notes) && <a class="notes-link" href={`#/jobs/${all[0]!.job_id}`}>Your notes</a>}</span>
          {exact.length > 0 && <span>{exact.map(h => <button class="link" key={h.id} onClick={() => setOpen([h])}>{dayWord(h.starts, s.now)} {clock(h.starts)}</button>)}</span>}
        </li>) })}</ul>
      {open && <KeptFree of={open} onClose={() => setOpen(null)} />}
    </section>
  )
}

function Waiting({ s }: { s: State }) {
  const { data: i } = useData<Insights>('/api/insights')
  if (!i || i.sent === 0) return null
  const week = i.weeks.at(-1)!
  return (
    <section class="numbers" aria-label="The hunt in numbers">
      <p>{list([`${week.sent.toLocaleString()} sent this week`, `${s.counts.waiting.toLocaleString()} waiting to hear`, ...(i.interviews > 0 ? [`${i.interviews.toLocaleString()} reached an interview`] : [])])}. <a href="#/working">See your results</a></p>
      {!s.demo && <p class="read">{s.mail_read === null ? 'Your agent hasn\'t read your email yet, so replies and rejections may be missing. Ask it to, in your chat.' : daysSince(s.mail_read, s.now) >= 3 ? `Your mailbox was last read ${since(s.mail_read, s.now)} ago, so something may be missing. Ask your agent to read it.` : `Counted from your mailbox, read ${since(s.mail_read, s.now) === 'just now' ? 'just now' : `${since(s.mail_read, s.now)} ago`}.`}</p>}
    </section>
  )
}

const nextResume = (): string => `Write my ${cv()} with me`
function NoResume() {
  return <li class="ask"><h3>You have no {cv()} saved</h3><p>Nearly every form wants one. Tell your agent <b>{nextResume()}</b>, and it asks about your work and writes the first one. If you have one already, paste it into the chat.</p><div class="row"><Copy text={nextResume()} label="Copy those words" /></div></li>
}
function FindSome({ s }: { s: State }) {
  return <li class="ask"><h3>{s.boards > 0 ? 'Nothing that fits yet' : 'Find the first ones'}</h3><p>{s.boards > 0 ? `The ${count(s.boards, 'employer')} your agent reads ${s.boards === 1 ? 'has' : 'have'} nothing that fits right now. Ask it to look again any time. ` : ''}Plenty of employers only post on these sites, and they only open for people. When you see a job you'd take, add it here, and your agent tells you how well it fits.</p><Sites s={s} /><div class="row"><a class="button ink" href="#/jobs?add">Add a job you found</a></div></li>
}

function ByHand({ s }: { s: State }) {
  if (s.pages_due.length + s.searches.length + s.corners.length === 0) return null
  return <section class="look" aria-labelledby="byhand"><h2 id="byhand">Look for yourself</h2><p class="fine">{s.searches.length > 0 ? 'Start with Companies. ' : s.corners.length > 0 && 'Small job sites for what you do. '}<a href="#/jobs?add">Add a job</a> you find {s.searches.length > 0 ? 'there' : 'on one of these'}, and your agent looks at that employer's new ones from then on.{s.searches.length > 0 && ' The others only open for people.'}</p><Sites s={s} /></section>
}
function Sites({ s }: { s: State }) {
  const { run, busy, problem } = useAct(), [gone, setGone] = useState<string[]>([])
  const keep = async (site: string, yes: boolean) => { if (await run('keep_corner', { site, keep: yes })) setGone(yes ? gone.filter(g => g !== site) : [...gone, site]) }
  return (
    <>
      <ul class="then">{s.searches.map(q => <li key={q.title}><span>{q.title}{q.place && <span class="mute">, {q.place}</span>}</span><span class="sites">{q.links.map(l => <a href={l.url} target="_blank" rel="noreferrer" aria-label={`${q.title} on ${l.site}`}>{l.site}</a>)}</span></li>)}{s.corners.map(c => <li key={c.site}><span><a href={c.url} target="_blank" rel="noreferrer">{c.site}</a><span class="mute">, for {c.why}{c.opened_at === null && '. Not opened yet'}</span></span><span class="two"><button class="link" disabled={busy} aria-label={`Looked at ${c.site}`} onClick={() => { void run('opened_corner', { site: c.site }) }}>Done for now</button><button class="link" disabled={busy} aria-label={`${c.site} isn't for me`} onClick={() => { void keep(c.site, false) }}>Not for me</button></span></li>)}{gone.map(g => <li key={`gone ${g}`}><span class="mute">{g} is off your list.</span><button class="link" disabled={busy} aria-label={`Bring back ${g}`} onClick={() => { void keep(g, true) }}>Undo</button></li>)}{s.pages_due.slice(0, 6).map(p => <li key={p.id}><a href={p.url} target="_blank" rel="noreferrer">{p.company}</a><button class="link" disabled={busy} aria-label={`Looked at ${p.company}`} onClick={() => { void run('looked_page', { id: p.id }) }}>Done for now</button></li>)}</ul><Problem>{problem}</Problem>
    </>
  )
}

const whoAt = (person: string | null, company: string): string => (person?.toLowerCase().includes(company.toLowerCase()) ? person : `${person ?? 'Someone'} at ${company}`)

const talked = (s: State) => s.agent_seen && s.rules.titles.length > 0
function FirstRun({ s }: { s: State }) {
  const linked = s.calendar.kind !== 'none' || s.calendar.read_only.length > 0, step = (done: boolean) => (done ? { class: 'ticked', 'aria-label': 'Done' } : {})
  return (
    <section class="first">
      <ol>
        <li {...step(s.agent_seen)}><h2>Connect your agent</h2><p>Claude, Cursor, Codex, or any other that speaks MCP. <a href="#/setup">Setup has the steps for each</a>.</p></li>
        <li {...step(talked(s))}><h2>Say "set up my job hunt"</h2><p>Say what work you do, where you live and the least you'd take. It comes back with jobs, and asks for your resume and the rest as it needs them. {s.rules.time_zone !== '' && `For now it guesses your time is ${s.rules.time_zone.replace(/_/g, ' ')}. Tell it if that's wrong.`}</p></li>
        <li {...step(linked)}><h2>Connect your calendar</h2><p>Interviews land on it with the link and your notes, and nobody gets offered a time you don't have. <a href="#/setup/calendar">Google, Apple or any other</a>.</p></li>
      </ol>
      <p>Already tracking your hunt somewhere? <a href="#/setup/data">Bring in a spreadsheet</a>.</p>
    </section>
  )
}

export const overdue = (s: State): State['owed'] => s.owed.filter((o) => {
  if (s.asks.some(a => a.kind === 'reply' && a.jobs[0]?.id === o.job.id)) return false
  const sending = s.to_send.find(r => r.job.id === o.job.id)
  if (sending && s.listening) return tooSlow(sending, s.now)
  return (!sending && s.rules.agent_replies !== 'itself') || Date.parse(s.now) - Date.parse(sending?.answered_at ?? o.at) > 24 * 3_600_000
})
type About = { job: Job | null, key: string, el: ComponentChildren, write?: boolean, now?: boolean, many?: number }
const byJob = (list: About[]): About[][] => {
  const groups = new Map<number | string, About[]>()
  for (const a of list) { const k = a.job?.id ?? a.key, g = groups.get(k); if (g) g.push(a); else groups.set(k, [a]) }
  return [...groups.values()]
}
const single = (a: State['asks'][number]): Job | null => (a.jobs.length === 1 ? a.jobs[0]! : null)
const quickOnes = (s: State): State['asks'] => {
  const busy = new Set([...s.tasks.map(t => t.job.id), ...s.unfinished.map(m => m.job_id), ...s.asks.filter(a => a.kind === 'reply').map(a => single(a)?.id)]), q = s.asks.filter(a => a.first === null && isQuick(a) && !settlesMany(a) && !busy.has(single(a)?.id ?? null))
  return q.length > 1 ? q : []
}
const FOLD_OVER = 2
const settlesMany = (a: State['asks'][number]): boolean => a.kind === 'question' && a.jobs.length > 1 && !writing(a)
const foldedOnes = (s: State, quick: State['asks']): State['asks'] => {
  const open = new Set([...s.tasks.map(t => t.job.id), ...s.unfinished.map(m => m.job_id), ...overdue(s).map(o => o.job.id), ...s.asks.filter(a => a.kind !== 'question').map(a => single(a)?.id)])
  const f = s.asks.filter(a => a.kind === 'question' && a.first === null && a.said.length === 0 && !quick.includes(a) && !settlesMany(a) && !open.has(single(a)?.id ?? null))
  return f.length > FOLD_OVER ? f : []
}
const FIT = ['strong', 'good', 'stretch'], bestFit = (a: State['asks'][number]): number => Math.min(...a.jobs.map(j => { const at = FIT.indexOf(j.fit ?? ''); return at < 0 ? FIT.length : at }), FIT.length)
const pays = (a: State['asks'][number]): number => worth(a.jobs.filter(j => j.stage === 'saved'))
const writing = (a: State['asks'][number]): boolean => a.kind === 'question' && a.choices === null && atLength(a.question)
const jobsAsking = (s: State, quick = quickOnes(s)): (number | string)[] => [...new Set([...s.tasks.map(t => t.job.id), ...(quick.length ? ['quick'] : []), ...s.asks.filter(a => a.kind !== 'apply' && !quick.includes(a)).map(a => single(a)?.id ?? `a${a.id}`), ...overdue(s).map(o => o.job.id), ...s.unfinished.map(m => m.job_id ?? `m${m.id}`)])]
const cards = (s: State): number => jobsAsking(s).length + Number(s.hand.length > 0) + Number(s.unsettled.length > 0) + Number(s.unsure.length > 0) + Number(s.zone_doubt !== null) + Number(s.next_resume !== null)
const things = (s: State): number => s.tasks.length + s.hand.length + s.asks.filter(a => a.kind !== 'apply').length + overdue(s).length + s.unfinished.length + Number(s.unsettled.length > 0) + Number(s.unsure.length > 0) + Number(s.zone_doubt !== null) + Number(s.next_resume !== null)
export const yoursNow = (s: State): number => (s.took ? Number(s.took.others.length > 0) : things(s) + s.offered.length + Number(s.to_decide.total > 0))

const list = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
const AT_A_GLANCE = 10
const named = (jobs: { company: string }[]): string[] => [...new Set(jobs.map(j => j.company))].map(c => { const n = jobs.filter(j => j.company === c).length; return n === 1 ? c : `${c} (${n})` })
const upTo = (xs: string[], n = 3): string => (xs.length <= n + 1 ? list(xs) : list([...xs.slice(0, n), `${xs.length - n} more`]))
const small = (t: string): string => (/^[A-Z][a-z]/.test(t) ? t[0]!.toLowerCase() + t.slice(1) : t)
const taskFor = (t: State['tasks'][number]): string => `${small(t.what)}${t.what.includes(t.job.company) ? '' : `, for ${t.job.company}`}`
const held = (s: State): number => new Set(s.asks.filter(a => a.kind === 'question').flatMap(a => a.jobs.filter(j => j.stage === 'saved').map(j => j.id))).size
const topAsk = (s: State): State['asks'][number] | undefined => s.asks.filter(settlesMany).sort((a, b) => b.jobs.length - a.jobs.length)[0]
type Due = { text: string, card: string } | { text: string, meeting: number }
const cardOf = (job: Job | null, key: string): string => `about-${job ? `j${job.id}` : key}`
function dueToday(s: State): Due[] {
  const today = dateKey(s.now), waiting = [...s.asks.filter(a => a.kind === 'reply').map(a => ({ who: a.jobs[0]?.company ?? a.to_whom ?? 'Someone', card: cardOf(single(a), `a${a.id}`) })), ...overdue(s).map(o => ({ who: o.job.company, card: cardOf(o.job, `o${o.id}`) }))]
  return [
    ...s.meetings.filter(m => dateKey(m.starts) === today).map(m => ({ text: `${m.title} at ${atTime(m)}`, meeting: m.id })),
    ...s.tasks.filter(t => t.due && dateKey(t.due) <= today).map(t => ({ card: cardOf(t.job, `t${t.id}`), text: `${taskFor(t)} (${t.due! < s.now ? 'was due' : 'due'} ${dateKey(t.due!) === today ? 'at' : lower(dayWord(t.due!, s.now))}${dateKey(t.due!) === today ? ` ${clock(t.due!)}` : ''})` })),
    ...waiting.filter((w, i) => waiting.findIndex(x => x.who === w.who) === i).map(w => ({ text: `an answer to ${w.who}`, card: w.card })),
  ]
}
const Jump = ({ go, children }: { go: () => void, children: ComponentChildren }) => <a href="#/" onClick={(e) => { e.preventDefault(); go() }}>{children}</a>
function Plan({ s, today, stops, onMeeting }: { s: State, today: Due[], stops: number, onMeeting: (id: number) => void }) {
  const urgent = s.asks.filter(a => a.first !== null), shown = today.slice(0, 4), more = today.length - shown.length
  if (today.length > 0) return <p class="plan">{shown.map((d, i) => <>{i > 0 && (i === shown.length - 1 && more === 0 ? ' and ' : ', ')}<Jump go={() => ('meeting' in d ? onMeeting(d.meeting) : document.getElementById(d.card)?.scrollIntoView({ block: 'start' }))}>{i === 0 ? d.text.replace(/^./, c => c.toUpperCase()) : d.text}</Jump></>)}{more > 0 && ` and ${more} more`}.{urgent[0] && <> Then <Jump go={() => document.getElementById(`ask${urgent[0]!.id}`)?.scrollIntoView({ block: 'start' })}>{urgent.length === 1 ? 'one question' : `${urgent.length} questions`} to answer soon</Jump>.</>}{things(s) > today.length + urgent.length && ' The rest can wait.'}</p>
  const task = s.tasks.filter(t => t.due).sort((a, b) => a.due!.localeCompare(b.due!))[0], meet = s.meetings[0], soon = task && (!meet || task.due! < meet.starts) ? `${taskFor(task).replace(`, for ${task.job.company}`, ` for ${task.job.company}`)}, due ${lower(dayWord(task.due!, s.now))} at ${clock(task.due!)}` : meet ? `${meet.title}, ${lower(dayWord(meet.starts, s.now))} at ${clock(meet.starts)}` : null
  const others = things(s) - Number(!!task && !!soon?.startsWith(small(task.what)))
  if (!soon && others === 0) return null
  if (stops > 0) return <p class="plan">It needs <Jump go={() => document.getElementById('stopped')?.scrollIntoView({ block: 'start' })}>{stops === 1 ? 'one answer' : `${stops} answers`} from you</Jump> before anything else goes out.{soon && <> Next: <b>{soon}</b>.</>}</p>
  if (urgent[0]) return <p class="plan">{soon && <>Next: <b>{soon}</b>. </>}If you only do one thing now, <Jump go={() => document.getElementById(`ask${urgent[0]!.id}`)?.scrollIntoView({ block: 'start' })}>answer {urgent[0].jobs.length === 1 ? `the question for ${urgent[0].jobs[0]!.company}` : 'the question at the top'}</Jump>.</p>
  const top = held(s) > 1 ? topAsk(s) : undefined
  return <p class="plan">{held(s) > 1 && 'Nothing is due today. '}{soon && <>Next: <b>{soon}</b>. </>}{top ? <>If you only do one thing now, <Jump go={() => document.getElementById(`ask${top.id}`)?.scrollIntoView({ block: 'center' })}>answer the question that settles {top.jobs.length} jobs</Jump>.</> : others > 0 && `${count(others, soon ? 'other thing' : 'thing')} below, for when you have a few minutes.`}</p>
}

const AT_ONCE = 4
const Row = ({ title, note, children }: { title: string, note?: string, children: ComponentChildren }) => <li class="fold"><details name="rest"><summary><h3>{title}</h3>{note && <span class="fine">{note}</span>}</summary>{children}</details></li>
function GotRight({ s, row }: { s: State, row?: boolean }) {
  const { run, busy, problem } = useAct(), shown = s.unsure.slice(0, AT_ONCE), one = shown.length === 1, left = s.unsure.length - shown.length
  const body = (
    <><p>{shown.every(a => a.from === 'your resume') ? `It took ${one ? 'this' : 'these'} from your ${cv()}` : `You didn't say ${one ? 'this' : 'these'} yourself`}, and employers will see {one ? 'it' : 'them'} on forms.</p>
      <dl class="right">{shown.map(a => <div key={a.id}><dt>{a.question}</dt><dd>{a.answer ?? <a href="#/answers">Private. Look at it in Answers</a>}{a.note && <p class="fine">Only your agent sees: {a.note}</p>}</dd></div>)}</dl>
      <div class="row"><button class="ink" disabled={busy} onClick={() => { void run('confirm_answers', { ids: shown.map(a => a.id) }) }}>{one ? 'That\'s right' : shown.length === 2 ? 'Both are right' : `All ${shown.length} are right`}</button><a class="button" href="#/answers">Change {one ? 'it' : 'one'}</a></div>{left > 0 && <p class="fine">Then {left} more.</p>}<Problem>{problem}</Problem></>
  ), ask = one ? 'Did your agent get this right?' : 'Did your agent get these right?'
  return row ? <Row title={ask} note={`${count(s.unsure.length, 'answer')} employers will see`}>{body}</Row> : <li class="ask"><h3>{ask}</h3>{body}</li>
}

function Mended({ s }: { s: State }) {
  const { run, busy, problem } = useAct()
  return <div class="ask mended" role="status"><h2>Your hunt was put back from a copy</h2><p>The file it's kept in was damaged. This is how it stood on {shortDay(s.mended!)} at {clock(s.mended!)}. Anything after that is missing, so ask your agent to read your email and fill it in. The damaged file is still in the same folder.</p><div class="row"><button disabled={busy} onClick={() => { void run('mended_seen', {}) }}>OK</button></div><Problem>{problem}</Problem></div>
}

function Stopped({ s, onDone }: { s: State, onDone: (d: Done) => void }) {
  const open = s.asks.filter(a => a.stops), mending = s.stopped.filter(a => a.answer !== null)
  return (
    <li class="ask quicks" key="stop" id="stopped"><h2>{open.length ? `Nothing goes out until you answer ${open.length === 1 ? 'this' : `these ${open.length}`}` : 'Your agent is putting something right'}</h2>
      {open.length === 0 && mending.map(a => <p key={a.id}>{a.question}<br /><b>{a.answer}</b></p>)}
      <ul>{open.map(a => <AskCard key={`a${a.id}`} a={a} now={s.now} quick onDone={onDone} />)}</ul>
      {open.length === 0 && <p>It starts applying again once that is done. If it isn't running, tell it <b>carry on with my job hunt</b>.</p>}
      {s.hand.length > 0 && <p class="fine">{upTo(named(s.hand))} {s.hand.length === 1 ? 'is' : 'are'} ready for you to send after that.</p>}</li>
  )
}

export const Today = ({ s }: { s: State }) => (wishing(s) ? <main class="today"><Wish s={s} /></main> : <Day s={s} />)
function Day({ s: all }: { s: State }) {
  const stopped = all.stopped.length > 0, stops = all.asks.filter(a => a.stops), took = all.took !== null, s: State = stopped || took ? { ...all, hand: [], asks: all.asks.filter(a => !a.stops), ...(took ? { to_decide: { rows: [], total: 0 } } : {}) } : all
  const [open, setOpen] = useState<number | null>(null), [job, setJob] = useState<number | null>(null), [done, setDone] = useState<Done[]>([]), [settled, setSettled] = useState<State['tasks']>([]), [passed, setPassed] = useState<{ j: Job, how: 'sent' | 'passed' }[]>([]), settle = (j: Job, how: 'sent' | 'passed') => setPassed([...passed.filter(x => x.j.id !== j.id), { j, how }])
  const yours = yoursNow(s), next = s.meetings[0], rest = s.meetings.slice(1), hi = s.rules.name ? `${s.rules.name}, ` : ''
  const dayOne = s.listening && s.counts.waiting + s.counts.talking + s.counts.interviewing + s.counts.offer === 0 && s.meetings.length === 0 && !took, early = s.listening && s.wish !== null && s.asks.length > 0 && Object.values(s.counts).every(n => n === 0), bare = talked(s) && s.counts.open === 0 && !early, noResume = talked(s) && !s.has_resume && !early && !(s.listening && (s.to_decide.total > 0 || s.hand.some(j => j.by_text) || passed.some(x => x.how === 'sent')) && s.counts.talking + s.counts.interviewing === 0), main = took || s.offered.length > 0 || stopped || bare || noResume || yours > 0 || done.length + settled.length > 0 || s.to_decide.rows.length > 0
  const empty = !talked(s) && Object.values(s.counts).every(n => n === 0)
  const oneText = dayOne && s.hand.length === 1 && s.hand[0]!.by_text !== null && s.tasks.length + s.asks.length === 0
  const today = dueToday(s), answerBy = s.offered.find(j => offerOf(j).answer_by)
  const say = took ? `${hi}you took the job at ${all.took!.job.company}.` : s.offered.length > 0 ? `${hi}you have ${s.offered.length === 1 ? 'an offer' : `${s.offered.length} offers`}.` : empty ? 'Let\'s get your hunt going.' : early ? `Nothing that fits yet, and ${s.asks.length === 1 ? 'one question' : `${s.asks.length} questions`} for you.` : today.length > 0 ? `${hi}${today.length === 1 ? 'one thing' : `${today.length} things`} for today.` : stops.length > 0 ? `${hi}your agent has stopped applying.` : passed.some(x => x.how === 'sent') && s.hand.length + s.asks.length + s.tasks.length === 0 ? `${hi}your application is in.` : oneText ? `${hi}${(JSON.parse(s.hand[0]!.by_text!) as ByText).opened_at ? 'did the text go?' : 'this one takes a text to apply.'}` : dayOne && cards(s) === 0 && s.to_decide.total > 0 ? `${hi}${s.to_decide.total === 1 ? 'this one looks like yours.' : `${s.to_decide.total} look like yours. Start at the top.`}` : cards(s) === 0 && s.to_decide.total > 0 ? `${hi}${s.rules.agent_applies === 'never' ? `${count(s.to_decide.total, 'job')} to send or skip.` : `${s.to_decide.total === 1 ? 'one job needs' : `${s.to_decide.total.toLocaleString()} jobs need`} a yes or no.`}` : held(s) > 1 ? `${hi}${held(s)} jobs are waiting on your answers.` : yours > 0 ? `${hi}nothing is due today.` : bare ? `${hi}let's find some jobs.` : noResume ? `${hi}one thing to do when you can.` : `${hi}nothing needs you right now.`
  const quick = quickOnes(s), folded = foldedOnes(s, quick), answered = (d: Done) => setDone([...done.filter(x => x.id !== d.id), d]), gone = done.filter(d => d.reply && !s.asks.some(a => a.id === d.id))
  const about: About[] = [
    ...s.tasks.map(t => ({ job: t.job, key: `t${t.id}`, now: t.due !== null && dateKey(t.due) <= dateKey(s.now), el: <TaskCard key={`t${t.id}`} t={t} now={s.now} onDone={x => setSettled([...settled.filter(y => y.id !== x.id), x])} /> })),
    ...settled.filter(x => !s.tasks.some(t => t.id === x.id)).map(t => ({ job: t.job, key: `x${t.id}`, el: <Settled key={`x${t.id}`} t={t} onUndo={() => setSettled(settled.filter(x => x.id !== t.id))} /> })),
    ...[...s.asks.filter(a => a.kind === 'reply').map(a => ({ id: a.id, job: single(a), key: `a${a.id}`, now: true, el: <ReplyCard key={`a${a.id}`} a={a} s={s} onDone={answered} /> })), ...gone.map(d => ({ id: d.id, job: d.reply!.job, key: `a${d.id}`, now: true, el: <Gone key={`g${d.id}`} d={d} s={s} onUndo={() => setDone(done.filter(x => x.id !== d.id))} /> }))].sort((a, b) => a.id - b.id),
    ...overdue(s).filter(o => !gone.some(d => d.reply!.job.id === o.job.id)).map(o => ({ job: o.job, key: `o${o.id}`, now: true, el: <Late key={`o${o.id}`} o={o} s={s} /> })),
    ...s.unfinished.map(m => ({ job: m.job_id === null ? null : [...s.owed.map(o => o.job), ...s.asks.flatMap(a => a.jobs), ...s.tasks.map(t => t.job)].find(j => j.id === m.job_id) ?? null, key: `m${m.id}`, el: <HowDidItGo key={`m${m.id}`} m={m} /> })),
    ...s.asks.filter(a => a.kind !== 'reply' && a.kind !== 'apply' && !quick.includes(a) && !folded.includes(a)).map(a => ({ job: single(a), key: `a${a.id}`, now: a.first !== null, write: writing(a) && a.first === null, many: settlesMany(a) ? a.jobs.length : 0, el: <AskCard key={`a${a.id}`} a={a} now={s.now} onDone={d => setDone([...done.filter(x => x.id !== d.id), d])} /> })),
  ]
  const groups = byJob(about), later = groups.filter(g => g.some(x => x.write) && !g.some(x => x.now || x.key.startsWith('t'))), first = groups.filter(g => !later.includes(g))
  const due = (g: About[]): boolean => g.some(x => x.now), timed = (g: About[]): boolean => g.some(x => /^[tmx]/.test(x.key))
  const reach = (g: About[]): number => Math.max(0, ...g.map(x => x.many ?? 0)), wide = first.filter(g => !timed(g) && !due(g) && reach(g) > 0).sort((a, b) => reach(b) - reach(a))
  const group = (g: About[]) => <li class={g.length > 1 ? 'about many' : 'about'} id={cardOf(g[0]!.job, g[0]!.key)} key={g[0]!.job ? `j${g[0]!.job.id}` : g[0]!.key}>{g.length > 1 && <h2><a href={`#/jobs/${g[0]!.job!.id}`}>{g[0]!.job!.company}</a> <span>{g[0]!.job!.role}</span></h2>}<ul key="all">{g.map(x => x.el)}</ul></li>
  const taps = first.length + quick.length + Number(s.unsettled.length > 0) + Number(s.unsure.length > 0) + Number(s.zone_doubt !== null) + Number(s.next_resume !== null) + s.hand.length > 0
  const panel = (title: string, list: State['asks']) => list.length > 0 && <li class="ask quicks" key={title}><h2>{title}</h2><ul>{list.map(a => <AskCard key={`a${a.id}`} a={a} now={s.now} fold onDone={answered} />)}</ul></li>
  const was = useRef(false), crowded = was.current = was.current || cards(s) > 4, asksOf = (gs: About[][]): State['asks'] => gs.flatMap(g => s.asks.filter(a => g.some(x => x.key === `a${a.id}`))), onlyAsks = (g: About[]): boolean => g.every(x => x.key.startsWith('a'))
  const others = first.filter(g => !timed(g) && !due(g) && !wide.includes(g)), write = [...asksOf(later), ...folded.filter(writing)], before = (a: State['asks'][number]) => s.meetings.find(m => a.jobs.some(j => j.id === m.job_id)), row = (a: State['asks'][number], among: string) => { const m = before(a), who = m && a.jobs.find(j => j.id === m.job_id)!.company; return <AskCard key={`a${a.id}`} a={a} now={s.now} fold among={among} onDone={answered} {...(m ? { note: `Before ${dayWord(m.starts, s.now).replace(/^T(?=oday|omorrow)/, 't')}, when you talk to ${who}` } : {})} /> }
  const soonest = (a: State['asks'][number], b: State['asks'][number]) => Number(!before(a)) - Number(!before(b)) || (before(a)?.starts ?? '').localeCompare(before(b)?.starts ?? '') || bestFit(a) - bestFit(b) || pays(b) - pays(a)
  const loose = [...asksOf(wide.slice(1)), ...asksOf(others.filter(onlyAsks)), ...folded.filter(a => !writing(a))].sort(soonest), tapped = [...loose.filter(a => isQuick(a) && !before(a)), ...quick].sort((a, b) => pays(b) - pays(a) || b.jobs.length - a.jobs.length), bigger = loose.filter(a => !tapped.includes(a)), more = tapped.slice(1), helps = new Set(more.flatMap(a => a.jobs.map(j => j.id))).size, best = atStake(more.flatMap(a => a.jobs.filter(j => j.stage === 'saved')))
  const left = done.filter(d => !d.reply && !s.asks.some(a => a.id === d.id)).map(d => <Answered key={`d${d.id}`} d={d} onUndo={() => setDone(done.filter(x => x.id !== d.id))} />)
  const short = (
    <>{s.zone_doubt && <ZoneDoubt {...s.zone_doubt} s={s} />}{first.filter(due).map(group)}{tapped[0] && <li class="ask quicks" key="quick"><ul><AskCard key={`a${tapped[0].id}`} a={tapped[0]} now={s.now} quick onDone={answered} />{more.length > 0 && <Row title={count(more.length, 'more quick one')} note={`For ${count(helps, 'job')}${best ? `, ${best}` : ''}`}><ul>{more.map(a => <AskCard key={`a${a.id}`} a={a} now={s.now} quick onDone={answered} />)}</ul></Row>}</ul></li>}{first.filter(g => timed(g) && !due(g)).map(group)}{s.next_resume && <NewResume n={s.next_resume} />}{s.unsettled.length > 0 && <Unsettled s={s} />}{wide.slice(0, 1).map(group)}{others.filter(g => !onlyAsks(g)).map(group)}{left}
      <li class="ask quicks" key="rest"><h2>The rest, a tap at a time</h2><ul>
        {bigger.filter(before).map(a => row(a, 'rest'))}
        {s.hand.length > 0 && <Row title={s.hand.length === 1 ? 'Ready for you to send' : `${s.hand.length} ready for you to send`} note={s.hand.some(j => j.changed) ? `${list(s.hand.filter(j => j.changed).slice(0, 3).map(j => j.company))} changed ${s.hand.filter(j => j.changed).length === 1 ? 'its posting' : 'their postings'}` : upTo(named(s.hand), AT_A_GLANCE)}><ul>{s.hand.map(j => <li key={j.id}><Hand j={j} name file={s.has_resume} s={s} onSettled={settle} /></li>)}</ul></Row>}
        {bigger.filter(a => !before(a)).map(a => row(a, 'rest'))}
        {s.unsure.length > 0 && <GotRight s={s} row />}
        {write.length > 0 && <Row title="Something to write" note={list([...new Set(write.flatMap(a => a.jobs.map(j => j.company)))])}><ul>{write.map(a => row(a, 'asks'))}</ul></Row>}
      </ul></li>{noResume && <NoResume />}{bare && <FindSome s={s} />}</>
  )
  const peek = (e: MouseEvent) => { const m = /^#\/jobs\/(\d+)$/.exec((e.target as Element).closest('a')?.getAttribute('href') ?? ''); if (m && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); setJob(Number(m[1])) } }
  return (
    <main class="today" onClick={peek}>
      <h1>{say[0]!.toUpperCase() + say.slice(1)}</h1>
      {!empty && !early && !took && !oneText && (answerBy ? <p class="plan">{answerBy.company} wants your answer by <b>{byDay(offerOf(answerBy).answer_by!, s.now)}</b>.</p> : s.offered.length === 0 && <Plan s={s} today={today} stops={stops.length} onMeeting={setOpen} />)}
      {!took && <News s={s} />}
      {!took && <TakenOff s={s} />}
      {s.claim && !took && <ClaimCard c={s.claim} />}
      {s.mended && <Mended s={s} />}
      {passed.some(x => !s.hand.some(h => h.id === x.j.id)) && <ul class="just">{passed.filter(x => !s.hand.some(h => h.id === x.j.id)).map(x => <Passed key={`p${x.j.id}`} j={x.j} how={x.how} onUndo={() => setPassed(passed.filter(y => y.j.id !== x.j.id))} />)}</ul>}
      {empty ? <FirstRun s={s} /> : (
        <>
          <div class={`split${main ? '' : ' calm'}${took || s.offered.length > 0 ? ' won' : ''}`}>
            {main && <div class="asks">{(took || s.offered.length > 0 || stopped || bare || noResume || cards(s) > 0 || done.length + settled.length > 0) && <ul>{took && <Took s={all} />}{!took && s.offered.map(j => <OfferCard key={`of${j.id}`} j={j} s={s} />)}{stopped && !took && <Stopped s={all} onDone={answered} />}{crowded ? short : <>{s.zone_doubt && <ZoneDoubt {...s.zone_doubt} s={s} />}{first.filter(due).map(group)}{first.filter(g => timed(g) && !due(g)).map(group)}{s.next_resume && <NewResume n={s.next_resume} />}{wide.map(group)}{quick.length > 0 && <li class="ask quicks" key="quick"><h2>Quick ones</h2><ul>{quick.map(a => <AskCard key={`a${a.id}`} a={a} now={s.now} quick onDone={answered} />)}</ul></li>}{first.filter(g => !timed(g) && !due(g) && !wide.includes(g)).map(group)}{s.hand.length > 0 && <li class="ask quicks" key="hand">{!(s.hand.length === 1 && s.hand[0]!.by_text) && <h2>{s.hand.length === 1 ? 'Ready for you to send' : `${s.hand.length} ready for you to send`}</h2>}<ul>{s.hand.slice(0, s.hand.length > 4 ? 3 : 4).map(j => <li key={j.id}><Hand j={j} name file={s.has_resume} s={s} onSettled={settle} /></li>)}</ul>{s.hand.length > 4 && <details class="rest"><summary>{upTo(named(s.hand.slice(3)), AT_A_GLANCE)}</summary><ul>{s.hand.slice(3).map(j => <li key={j.id}><Hand j={j} name file={s.has_resume} s={s} onSettled={settle} /></li>)}</ul></details>}</li>}{panel('Worth a minute each', folded.filter(a => !writing(a)))}{s.unsettled.length > 0 && <Unsettled s={s} />}{s.unsure.length > 0 && <GotRight s={s} />}{done.filter(d => !s.asks.some(a => a.id === d.id)).map(d => <Answered key={`d${d.id}`} d={d} onUndo={() => setDone(done.filter(x => x.id !== d.id))} />)}{noResume && <NoResume />}{bare && <FindSome s={s} />}{later.length > 0 && taps && <li class="words" key="words"><h2>When you have a few minutes to write</h2></li>}{later.map(group)}{panel('When you have a few minutes to write', folded.filter(writing))}</>}</ul>}<ToDecide s={s} /></div>}
            {!(early || dayOne) && <aside>
              {(next || !bare) && <section class={`side-next${next && dateKey(next.starts) === dateKey(s.now) ? ' now' : ''}`} aria-labelledby="next">
                <h2 id="next">Next up</h2>
                {next
                  ? <div class="next"><p class="when">{dayWord(next.starts, s.now)}, <b>{atTime(next)}</b></p><h3><button class="link" onClick={() => setOpen(next.id)}>{next.title}</button></h3>{next.with_whom && <p>{next.with_whom}</p>}<Doubt m={next} />
                      {next.link ? <><Where at={next.link} /><Trip m={next} /></> : <p>No link yet. Your agent has been told to get one.</p>}
                      {next.prep && <details><summary>Your notes for it</summary><Prep text={next.prep} /></details>}</div>
                  : <p class="mute">Nothing is booked in the next two weeks.</p>}
                {rest.length > 0 && <ul class="then">{rest.slice(0, 6).map(m => <li><button class="link" onClick={() => setOpen(m.id)}>{m.title}</button><span>{dayWord(m.starts, s.now)} {atTime(m)}</span></li>)}</ul>}
              </section>}
              <Held s={s} />
              {s.old_profiles.length > 0 && !took && <p class="nudge">{list(s.old_profiles)} still {s.old_profiles.length === 1 ? 'shows' : 'show'} your old {cv()}. <a href="#/answers">See which to update</a></p>}
              {!bare && !took && <ByHand s={s} />}
              {s.calendar.error && <Problem>Calendar: {s.calendar.error} <a href="#/setup/calendar">Fix it in Setup</a></Problem>}
              {s.calendar.kind === 'none' && s.calendar.read_only.length === 0 && !s.demo && <p class="nudge">No calendar is connected, so interviews only show up here. <a href="#/setup/calendar">Connect one</a></p>}
            </aside>}
            <InPlay s={s} />
          </div>
          <Waiting s={s} />
          <Feed s={s} />
        </>
      )}
      {job !== null && <JobSheet id={job} s={s} onClose={() => setJob(null)} onOther={setJob} />}
      {open !== null && <MeetingSheet id={open} meetings={s.meetings} asked={s.asked} now={s.now} loose={s.calendar.kind === 'none'} onClose={() => setOpen(null)} />}
    </main>
  )
}
