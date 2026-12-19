import { googleLink } from '../src/calendar/link.ts'
import { useState } from 'preact/hooks'
import { clock, count, type Job, localInput, type Meeting, shortDay, type State, useAct, useData, weekdayName } from './lib.ts'
import { Match, needsOf } from './match.tsx'
import { type Bit, type Block, readNotes } from './notes.ts'
import { Area, Field, filled, formData, Problem, Sheet } from './ui.tsx'

const Bits = ({ of }: { of: Bit[] }) => <>{of.map(b => (b.href ? <a href={b.href} target="_blank" rel="noreferrer">{b.text}</a> : b.strong ? <b>{b.text}</b> : b.text))}</>
const Blocks = ({ of }: { of: Block[] }) => <>{of.map(b => (b.kind === 'head' ? <h4>{b.text}</h4> : b.kind === 'list' ? <ul>{b.items.map(i => <li><Bits of={i} /></li>)}</ul> : <p><Bits of={b.bits} /></p>))}</>
export function Prep({ text }: { text: string }) {
  const { first, more } = readNotes(text)
  return <div class="prep"><Blocks of={first} />{more.length > 0 && <details><summary>More, if you have time</summary><Blocks of={more} /></details>}</div>
}

export function Notes({ id, act, text }: { id: number, act: 'note_task' | 'change_meeting', text: string | null }) {
  const { run, busy, problem } = useAct(), [writing, setWriting] = useState(false)
  if (!writing) return <div class="notes">{text ? <Prep text={text} /> : <p class="mute">No notes for this one yet.</p>}<p class="fine"><button class="link" onClick={() => setWriting(true)}>Write in these notes</button></p></div>
  return (
    <form class="notes" onSubmit={(e) => { void run(act, { id, prep: formData(e).prep ?? '' }).then((r) => { if (r) setWriting(false) }) }}>
      <Area label="Your notes" name="prep" defaultValue={text ?? ''} rows={Math.min(24, Math.max(8, (text ?? '').split('\n').length + 2))} hint="Your agent can't take out what you write here." />
      <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => setWriting(false)}>Back</button></div>
    </form>
  )
}

export function TheyAsk({ id }: { id: number }) {
  const { data } = useData<{ job: Job }>(`/api/jobs/${id}`), needs = data ? needsOf(data.job) : [], open = needs.filter(n => n.must && !n.have).length
  return data && needs.length > 0 ? <details><summary>What they ask for{open > 0 && `, ${count(open, 'thing')} you haven't covered`}</summary><Match j={data.job} /></details> : null
}

function ToGoogle({ m }: { m: Meeting }) {
  const { run } = useAct(), open = <a class="button quiet" href={googleLink(m)} target="_blank" rel="noreferrer" onClick={() => { void run('by_hand', { id: m.id }) }}>{m.by_hand ? 'Add it again' : 'Put it on Google Calendar'}</a>
  if (m.by_hand === m.starts) return <p class="fine">You opened this in Google Calendar. It's there if you pressed Save. <a href={googleLink(m)} target="_blank" rel="noreferrer">Open it again</a></p>
  return <div class="to-google">{m.by_hand && <p><b>It has moved since you put it on Google Calendar.</b> Delete the one on {weekdayName(m.by_hand)} at {clock(m.by_hand)} there, then add this one.</p>}<p>{open}</p></div>
}

export function MeetingSheet({ id, meetings, asked, now, onClose, loose }: { id: number, meetings: Meeting[], asked: State['asked'], now: string, onClose: () => void, loose: boolean }) {
  const m = meetings.find(x => x.id === id), { run, busy, problem } = useAct(), [mode, setMode] = useState<'read' | 'change' | 'cancel'>('read')
  if (!m) return null
  const minutes = Math.round((Date.parse(m.ends) - Date.parse(m.starts)) / 60_000), ahead = Date.parse(m.starts) > Date.parse(now)
  return (
    <Sheet title={m.title} sub={`${weekdayName(m.starts)}, ${shortDay(m.starts).split(', ').at(-1)} at ${clock(m.starts)}, ${minutes} minutes`} onClose={onClose}>
      {mode === 'read' && <>
        {m.with_whom && <p>With {m.with_whom}</p>}
        {m.link && (/^https?:\/\//.test(m.link) ? <p><a class="button" href={m.link} target="_blank" rel="noreferrer">Join</a></p> : <p>{m.link}</p>)}
        {ahead && loose && <ToGoogle m={m} />}
        {ahead ? <Notes id={id} act="change_meeting" text={m.prep} /> : m.prep ? <Prep text={m.prep} /> : <p class="mute">No notes for this one yet.</p>}
        {ahead && m.job_id !== null && <TheyAsk id={m.job_id} />}
        {ahead && asked.length > 0 && <details><summary>What you've been asked before</summary><ul class="asked">{asked.map(a => <li><b>{a.company}</b>{a.asked.split('\n').filter(l => l.trim()).map(l => <p>{l}</p>)}</li>)}</ul></details>}
        {m.cal_error && <Problem>It isn't on your calendar yet. {m.cal_error}</Problem>}
        <div class="row">{m.job_id && <a class="button quiet" href={`#/jobs/${m.job_id}`}>About the job</a>}{ahead && <><button onClick={() => setMode('change')}>Change it</button><button class="plain" onClick={() => setMode('cancel')}>Cancel it</button></>}</div>
      </>}
      {mode === 'change' && <form onSubmit={(e) => { void run('change_meeting', { id, ...(() => { const { minutes: n, ...d } = filled(formData(e)); return { ...d, minutes: Number(n) } })() }).then((r) => { if (r) setMode('read') }) }}>
        <Field label="What it's called" name="title" defaultValue={m.title} required />
        <div class="pair"><Field label="Starts" name="starts" type="datetime-local" defaultValue={localInput(m.starts)} required /><Field label="Minutes" name="minutes" type="number" min={5} max={600} defaultValue={String(minutes)} required /></div>
        <Field label="Link or phone" name="link" defaultValue={m.link ?? ''} /><Field label="Who with" name="with_whom" defaultValue={m.with_whom ?? ''} />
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

export function NewMeeting({ onClose, job }: { onClose: () => void, job?: { id: number, company: string } }) {
  const { run, busy, problem } = useAct()
  return (
    <Sheet title="Book a meeting" onClose={onClose}>
      <form onSubmit={(e) => { const { minutes, ...d } = filled(formData(e)); void run('book', { ...d, minutes: Number(minutes), ...(job ? { job_id: job.id } : {}) }).then((r) => { if (r) onClose() }) }}>
        <Field label="What it's called" name="title" defaultValue={job ? `${job.company}, ` : ''} required hint="Company first, so it reads well on a phone." />
        <div class="pair"><Field label="Starts" name="starts" type="datetime-local" required /><Field label="Minutes" name="minutes" type="number" min={5} max={600} defaultValue="30" required /></div>
        <Field label="Link or phone" name="link" /><Field label="Who with" name="with_whom" /><Area label="Notes" name="prep" />
        {problem && /doesn't work/.test(problem) && <Field label="Book it anyway because" name="anyway" hint="Only if you mean it. This is written into the history." />}
        <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Book it</button></div>
      </form>
    </Sheet>
  )
}
