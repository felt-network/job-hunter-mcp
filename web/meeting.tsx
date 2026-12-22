import { googleLink } from '../src/calendar/link.ts'
import { goThere, leaveBy, placeOf } from '../src/text.ts'
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { clock, count, dayWord, type Job, localInput, lower, type Meeting, shortDay, type State, useAct, useData, weekdayName } from './lib.ts'
import { Match, needsOf, Told } from './match.tsx'
import { type Bit, type Block, readNotes } from '../src/notes.ts'
import { Area, Copy, Field, filled, formData, Pick, Problem, Sheet } from './ui.tsx'

const Bits = ({ of }: { of: Bit[] }) => <>{of.map(b => (b.href ? <a href={b.href} target="_blank" rel="noreferrer">{b.text}</a> : b.strong ? <b>{b.text}</b> : b.text))}</>
const Blocks = ({ of }: { of: Block[] }) => <>{of.map(b => (b.kind === 'head' ? <h4>{b.text}</h4> : b.kind === 'code' ? <pre tabIndex={0}><code>{b.text}</code></pre> : b.kind === 'list' ? <ul>{b.items.map(i => <li><Bits of={i} /></li>)}</ul> : <p><Bits of={b.bits} /></p>))}</>
export function Where({ at }: { at: string }) {
  const place = placeOf(at)
  if (place.kind === 'link') return <p><a class="button" href={at} target="_blank" rel="noreferrer">Join</a></p>
  return <p>{at}{place.kind !== 'words' && <> <a href={place.href} {...(place.kind === 'map' ? { target: '_blank', rel: 'noreferrer' } : {})}>{place.kind === 'map' ? 'Directions' : 'Call'}</a></>}</p>
}

export function Trip({ m }: { m: Meeting }) {
  const { run, busy, problem } = useAct(), [asking, setAsking] = useState(false), leave = leaveBy(m)
  if (!goThere(m)) return null
  if (leave && !asking) return <p class="trip"><b>Leave by {clock(leave)}</b> to be 10 minutes early. {m.travel} minutes to get there. <button class="link" onClick={() => setAsking(true)}>Change</button></p>
  return <form class="trip" onSubmit={(e) => { void run('change_meeting', { id: m.id, travel: Number(formData(e).travel) }).then((r) => { if (r) setAsking(false) }) }}><Field label="Minutes to get there" name="travel" type="number" min={0} max={600} defaultValue={m.travel === null ? '' : String(m.travel)} required /><button disabled={busy}>Save</button>{!leave && <p class="fine">Then this tells you when to leave.</p>}<Problem>{problem}</Problem></form>
}

export function Doubt({ m }: { m: Meeting }) {
  const { run, busy, problem } = useAct()
  return m.not_confirmed === null ? null : <div class="doubt"><p><b>They haven't confirmed this time.</b> {m.not_confirmed}</p><p><button class="link" disabled={busy} onClick={() => { void run('change_meeting', { id: m.id, not_confirmed: '' }) }}>They confirmed {clock(m.starts)}</button></p><Problem>{problem}</Problem></div>
}

export function Prep({ text }: { text: string }) {
  const { first, more, practice } = readNotes(text)
  return <div class="prep"><Blocks of={first} />{practice.length > 0 && <section class="cards"><h4>Practice out loud</h4><p class="fine">{count(practice.length, 'question')}, about {practice.length * 2} minutes. Answer each one out loud, then open it and compare.</p>{practice.map(c => <details key={c.ask}><summary>{c.ask}</summary><Blocks of={c.answer} /></details>)}</section>}{more.length > 0 && <details><summary>More, if you have time</summary><Blocks of={more} /></details>}</div>
}

export function Notes({ id, act, text, quiet = false }: { id: number, act: 'note_task' | 'note_job' | 'change_meeting', text: string | null, quiet?: boolean }) {
  const { run, busy, problem } = useAct(), [writing, setWriting] = useState(false)
  if (!writing) return <div class="notes">{text ? <Prep text={text} /> : !quiet && <p class="mute">No notes for this one yet.</p>}<p class="fine"><button class="link" onClick={() => setWriting(true)}>Write in these notes</button></p></div>
  return (
    <form class="notes" onSubmit={(e) => { void run(act, { id, prep: formData(e).prep ?? '' }).then((r) => { if (r) setWriting(false) }) }}>
      <Area label="Your notes" name="prep" defaultValue={text ?? ''} rows={Math.min(24, Math.max(8, (text ?? '').split('\n').length + 2))} hint="Your agent can't take out what you write here." />
      <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => setWriting(false)}>Back</button></div>
    </form>
  )
}

export function TheyAsk({ id }: { id: number }) {
  const { data } = useData<{ job: Job }>(`/api/jobs/${id}`), needs = data ? needsOf(data.job) : [], open = needs.filter(n => n.must && !n.have).length
  return data && <><Told j={data.job} />{needs.length > 0 && <details><summary>What they ask for{open > 0 && `, ${count(open, 'thing')} you haven't covered`}</summary><Match j={data.job} /></details>}</>
}

function ToGoogle({ m }: { m: Meeting }) {
  const { run } = useAct(), open = <a class="button quiet" href={googleLink(m)} target="_blank" rel="noreferrer" onClick={() => { void run('by_hand', { id: m.id }) }}>{m.by_hand ? 'Add it again' : 'Put it on Google Calendar'}</a>
  if (m.by_hand === m.starts) return <p class="fine">You opened this in Google Calendar. It's there if you pressed Save. <a href={googleLink(m)} target="_blank" rel="noreferrer">Open it again</a></p>
  return <div class="to-google">{m.by_hand && <p><b>It has moved since you put it on Google Calendar.</b> Delete the one on {weekdayName(m.by_hand)} at {clock(m.by_hand)} there, then add this one.</p>}<p>{open}</p></div>
}

export const Practice = ({ what, first = 'Nervous?' }: { what: string, first?: ComponentChildren }) => { const say = `Practice ${what} with me`; return <p class="practice">{first} Tell your agent <b>{say}</b>. It asks, you answer, and it helps you tighten what you said. <Copy text={say} /></p> }

export function MeetingSheet({ id, meetings, asked, now, onClose, loose }: { id: number, meetings: Meeting[], asked: State['asked'], now: string, onClose: () => void, loose: boolean }) {
  const m = meetings.find(x => x.id === id), { run, busy, problem } = useAct(), [mode, setMode] = useState<'read' | 'change' | 'cancel'>('read'), [moving, setMoving] = useState<{ id: number, to: string, text: string, title: string } | null>(null)
  if (moving) return (
    <Sheet title={moving.title} sub={`Asking ${moving.to} for a new time`} onClose={onClose}>
      <p>Your agent sends this to {moving.to}, and the times in it are kept free until they pick one:</p>
      <blockquote class="outgoing">{moving.text.split('\n').map(l => <>{l}<br /></>)}</blockquote>
      <Problem>{problem}</Problem>
      <div class="row"><button class="ink" onClick={onClose}>Done</button><button class="plain" disabled={busy} onClick={() => { void run('reopen_ask', { id: moving.id }).then((r) => { if (r) onClose() }) }}>Don't send it yet</button></div>
      <p class="fine">Don't send it yet puts it on Today as a draft, so you can change the words or drop it.</p>
    </Sheet>
  )
  if (!m) return null
  const minutes = Math.round((Date.parse(m.ends) - Date.parse(m.starts)) / 60_000), ahead = Date.parse(m.starts) > Date.parse(now)
  return (
    <Sheet title={m.title} sub={`${weekdayName(m.starts)}, ${shortDay(m.starts).split(', ').at(-1)} at ${clock(m.starts)}, ${minutes} minutes`} onClose={onClose}>
      {mode === 'read' && <>
        {ahead && <Doubt m={m} />}
        {m.with_whom && <p>With {m.with_whom}</p>}
        {m.link && <Where at={m.link} />}
        {ahead && <Trip m={m} />}
        {ahead && loose && <ToGoogle m={m} />}
        {ahead ? <Notes id={id} act="change_meeting" text={m.prep} /> : m.prep ? <Prep text={m.prep} /> : <p class="mute">No notes for this one yet.</p>}
        {ahead && <Practice what={`my ${m.title.split(',')[0]} interview`} />}
        {ahead && m.job_id !== null && <TheyAsk id={m.job_id} />}
        {ahead && asked.length > 0 && <details><summary>What you've been asked before</summary><ul class="asked">{asked.map(a => <li><b>{a.company}</b>{a.asked.split('\n').filter(l => l.trim()).map(l => <p>{l}</p>)}</li>)}</ul></details>}
        {m.cal_error && <Problem>It isn't on your calendar yet. {m.cal_error}</Problem>}
        <div class="row">{m.job_id && <a class="button quiet" href={`#/jobs/${m.job_id}`}>About the job</a>}{m.job_id !== null && (m.state === 'booked' || m.state === 'missed') && <button class="ink" disabled={busy} onClick={() => { void run('reschedule', { id }).then((r) => { if (r && typeof r === 'object') { const x = r as { id: number, to: string, text: string }; setMoving({ ...x, title: m.title }) } }) }}>Reschedule</button>}{ahead && <><button onClick={() => setMode('change')}>Change it</button><button class="plain" onClick={() => setMode('cancel')}>Cancel it</button></>}</div>
        {m.job_id !== null && (m.state === 'booked' || m.state === 'missed') && <p class="fine">Reschedule holds three free times inside your hours and has your agent offer them{m.with_whom ? ` to ${m.with_whom}` : ''}{ahead ? ', then takes this one off your calendar' : ''}.</p>}
        <Problem>{problem}</Problem>
      </>}
      {mode === 'change' && <form onSubmit={(e) => { void run('change_meeting', { id, ...(() => { const { minutes: n, ...d } = filled(formData(e)); return { ...d, minutes: Number(n) } })() }).then((r) => { if (r) setMode('read') }) }}>
        <Field label="What it's called" name="title" defaultValue={m.title} required />
        <div class="pair"><Field label="Starts" name="starts" type="datetime-local" defaultValue={localInput(m.starts)} required /><Field label="Minutes" name="minutes" type="number" min={5} max={600} defaultValue={String(minutes)} required /></div>
        <Field label="Link, address or phone" name="link" defaultValue={m.link ?? ''} /><Field label="Who with" name="with_whom" defaultValue={m.with_whom ?? ''} />
        {problem && /doesn't work/.test(problem) && <Field label="Do it anyway because" name="anyway" hint="Only if you mean it. This is written into the history." />}
        <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => setMode('read')}>Back</button></div>
      </form>}
      {mode === 'cancel' && <form onSubmit={(e) => { void run('cancel_meeting', { id, why: formData(e).why }).then((r) => { if (r) onClose() }) }}>
        <p>This takes it off your calendar. It doesn't tell them, so someone has to.</p><Field label="Why" name="why" required /><Problem>{problem}</Problem>
        <div class="row"><button class="ink" disabled={busy}>Cancel the meeting</button><button type="button" class="plain" onClick={() => setMode('read')}>Keep it</button></div>
      </form>}
    </Sheet>
  )
}

export type Kept = State['holds'][number]
const IN_PLAY = ['talking', 'interviewing', 'offer'] as const
function WhichJob() {
  const lists = IN_PLAY.map(t => useData<{ rows: Job[] }>(`/api/jobs?tab=${t}`).data?.rows ?? []), jobs = lists.flat().sort((a, b) => a.company.localeCompare(b.company))
  return jobs.length > 0 ? <Pick label="Which job is it for?" name="job_id" options={[['', 'None of these'], ...jobs.map(j => [String(j.id), `${j.company}, ${j.role}`] as [string, string])]} /> : null
}
export function NewMeeting({ onClose, job, kept }: { onClose: () => void, job?: { id: number, company: string }, kept?: Kept }) {
  const { run, busy, problem } = useAct(), about = job?.id ?? kept?.job_id ?? null
  return (
    <Sheet title={kept ? kept.loose ? `When did ${kept.person} pick?` : `${kept.person} picked this` : 'Book a meeting'} {...(kept && !kept.loose ? { sub: `${weekdayName(kept.starts)}, ${shortDay(kept.starts).split(', ').at(-1)} at ${clock(kept.starts)}` } : {})} onClose={onClose}>
      <form onSubmit={(e) => { const { minutes, job_id, ...d } = filled(formData(e)), id = about ?? (job_id ? Number(job_id) : null); void run('book', { ...d, minutes: Number(minutes), ...(id === null ? {} : { job_id: id }) }).then((r) => { if (r) onClose() }) }}>
        {about === null && <WhichJob />}
        <Field label="What it's called" name="title" defaultValue={kept ? [kept.company, kept.person].filter(Boolean).join(', ') : job ? `${job.company}, ` : ''} required hint="Company first, so it reads well on a phone." />
        <div class="pair"><Field label="Starts" name="starts" type="datetime-local" defaultValue={kept && localInput(kept.starts)} required /><Field label="Minutes" name="minutes" type="number" min={5} max={600} defaultValue={kept && !kept.loose ? String(Math.round((Date.parse(kept.ends) - Date.parse(kept.starts)) / 60_000)) : '30'} required /></div>
        <Field label="Link, address or phone" name="link" /><Field label="Who with" name="with_whom" defaultValue={kept?.person} />{!kept && <Area label="Notes" name="prep" />}
        {problem && /doesn't work/.test(problem) && <Field label="Book it anyway because" name="anyway" hint="Only if you mean it. This is written into the history." />}
        <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Book it</button></div>
      </form>
    </Sheet>
  )
}
export const anyTime = (of: Kept[], now: string): [Kept[], string][] => {
  const by = new Map<string, Kept[]>()
  for (const h of of) { const k = `${clock(h.starts)} to ${clock(h.ends)}`; by.set(k, [...by.get(k) ?? [], h]) }
  return [...by].map(([hours, l]) => { const days = l.map(h => lower(dayWord(h.starts, now))); return [l, `any time ${days.length > 1 ? `${days.slice(0, -1).join(', ')} or ${days.at(-1)}` : days[0]}, ${hours}`] })
}
export function KeptFree({ of, onClose }: { of: Kept[], onClose: () => void }) {
  const { run, busy, problem } = useAct(), [picked, setPicked] = useState(false), h = of[0]!, loose = h.loose === 1
  if (picked) return <NewMeeting kept={h} onClose={onClose} />
  const drop = () => { void Promise.all(of.map(x => run('release_hold', { id: x.id }))).then((r) => { if (r.every(Boolean)) onClose() }) }
  return (
    <Sheet title={loose ? `Offered to ${h.person}` : `Kept free for ${h.person}`} sub={loose ? `${of.map(x => `${weekdayName(x.starts)}, ${shortDay(x.starts).split(', ').at(-1)}`).join(' or ')}, any time from ${clock(h.starts)} to ${clock(h.ends)}` : `${weekdayName(h.starts)}, ${shortDay(h.starts).split(', ').at(-1)} at ${clock(h.starts)}`} onClose={onClose}>
      <p>{loose ? 'That\'s too much time to keep free, so someone else could still be booked in it.' : `Nobody else is offered this time until ${h.person} picks one or you let it go.`}</p>
      <div class="row"><button class="ink" onClick={() => setPicked(true)}>{loose ? 'They picked a time' : 'They picked this one'}</button><button disabled={busy} onClick={drop}>{loose ? 'Take it off this list' : 'Let it go'}</button></div><Problem>{problem}</Problem>
      <p class="fine">{loose ? 'Taking it off' : 'Letting it go'} doesn't tell them. If they've been offered it, someone should.</p>
    </Sheet>
  )
}
