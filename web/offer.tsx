import { useState } from 'preact/hooks'
import { offerOf } from '../src/offer.ts'
import { atTime, byDay, dateKey, dayWord, type Job, lower, type State, useAct } from './lib.ts'
import { Area, Copy, Field, formData, Problem } from './ui.tsx'

const full = (day: string): string => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(Date.parse(`${day}T12:00Z`))

export function OfferCard({ j, s, here }: { j: Job, s: State, here?: boolean }) {
  const { run, busy, problem } = useAct(), [mode, setMode] = useState<'read' | 'change' | 'yes' | 'no'>('read'), o = offerOf(j)
  const before = s.meetings.filter(m => m.job_id !== null && m.job_id !== j.id && (!o.answer_by || dateKey(m.starts) <= o.answer_by)), say = (kind: 'accepted' | 'withdrawn', text: string) => { void run('log', { job_id: j.id, kind, text }) }
  return (
    <li class="ask offer">
      <h2>{here ? 'They offered you the job' : <><a href={`#/jobs/${j.id}`}>{j.company}</a> offered you the job</>}</h2>
      {mode === 'change' ? <form onSubmit={(e) => { void run('offer', { id: j.id, ...formData(e) }).then((r) => { if (r) setMode('read') }) }}>
        <Field label="Pay" name="pay" defaultValue={o.pay ?? ''} /><div class="pair"><Field label="First day" name="starts" type="date" defaultValue={o.starts ?? ''} /><Field label="Answer by" name="answer_by" type="date" defaultValue={o.answer_by ?? ''} /></div><Area label="Anything else in it" name="rest" rows={2} defaultValue={o.rest ?? ''} />
        <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => setMode('read')}>Back</button></div></form> : <>
        {!here && <p>{j.role}</p>}
        {(o.pay || o.starts) && <dl class="terms">{o.pay && <div><dt>Pay</dt><dd>{o.pay}</dd></div>}{o.starts && <div><dt>First day</dt><dd>{full(o.starts)}</dd></div>}</dl>}
        {o.rest && <p>{o.rest}</p>}
        <p>{o.answer_by ? <>They want your answer by <b>{byDay(o.answer_by, s.now)}</b>. </> : 'Ask them when they need your answer. '}{before.length > 0 && <>You still talk to {before.map((m, i) => <>{i > 0 && (i === before.length - 1 ? ' and ' : ', ')}<b>{m.job?.company ?? m.title}</b> {lower(dayWord(m.starts, s.now))} at {atTime(m)}</>)}{o.answer_by && ' before that'}.</>} <button class="link" onClick={() => setMode('change')}>{o.pay ? 'Change this' : 'Write down what they offered'}</button></p>
        {mode === 'read' ? <div class="row"><button class="ink" disabled={busy} onClick={() => setMode('yes')}>I'm taking it</button><button disabled={busy} onClick={() => setMode('no')}>I'm turning it down</button></div>
          : <div class="sure"><p><b>{mode === 'yes' ? `Have you told ${j.company} yes?` : `Have you told ${j.company} no?`}</b> This only writes it down here. It doesn't tell them.</p><div class="row"><button class="ink" disabled={busy} onClick={() => { if (mode === 'yes') say('accepted', 'You took the job'); else say('withdrawn', 'You turned down their offer') }}>{mode === 'yes' ? 'Yes, I took it' : 'Yes, I said no'}</button><button class="plain" onClick={() => setMode('read')}>Not yet</button></div></div>}
        <Problem>{problem}</Problem></>}
    </li>
  )
}

const TELL = 'I took a job. Help me tell the others.'
export function Took({ s }: { s: State }) {
  const { job, others } = s.took!, o = offerOf(job)
  return (
    <li class="ask offer"><h2>{o.starts ? `You start ${full(o.starts)}` : 'Well done'}</h2>
      {o.pay && <p>{job.role}, {o.pay}.</p>}
      {others.length > 0 ? <><p>{others.length === 1 ? 'One company is' : `${others.length} companies are`} still expecting you:</p><ul class="then">{others.map(j => { const m = s.meetings.find(x => x.job_id === j.id); return <li key={j.id}><a href={`#/jobs/${j.id}`}>{j.company}</a><span>{m ? `${dayWord(m.starts, s.now)} ${atTime(m)}` : j.stage === 'offer' ? 'Their offer' : j.role}</span></li> })}</ul><p class="practice">Tell your agent <b>{TELL}</b> <Copy text={TELL} /></p></> : <p>Nobody else is waiting on you.</p>}
      <p class="fine">Your agent has stopped applying. Still looking? Tell it so.</p></li>
  )
}
