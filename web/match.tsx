import { useState } from 'preact/hooks'
import { toldOf } from '../src/basics.ts'
import type { Need } from '../src/hunt.ts'
import { type Job, useAct, cv } from './lib.ts'
import { Copy, formData, Problem } from './ui.tsx'

export const needsOf = (j: Job): Need[] => (j.needs === null ? [] : JSON.parse(j.needs) as Need[])

function Ask({ j, n }: { j: Job, n: Need }) {
  const { run, busy, problem } = useAct(), [open, setOpen] = useState(false), say = (have: string | null) => { void run('have_it', { job_id: j.id, ask: n.ask, have }).then((r) => { if (r) setOpen(false) }) }
  return (
    <li class={n.have ? '' : n.must ? 'gap must' : 'gap'}><p><b>{n.ask}</b>{!n.have && !n.must && <span class="mute"> (nice to have)</span>}</p>
      {open ? <form class="row" onSubmit={(e) => { say(formData(e).have!) }}><input name="have" aria-label={`What you have for: ${n.ask}`} placeholder="In a few words" defaultValue={n.have ?? ''} required autocomplete="off" /><button class="ink" disabled={busy}>Save</button>{n.have && <button type="button" disabled={busy} onClick={() => say(null)}>I don't have this</button>}<button type="button" class="plain" onClick={() => setOpen(false)}>Back</button></form>
        : n.have ? <p>{n.have} <button class="link quiet" aria-label={`Change what you have for: ${n.ask}`} onClick={() => setOpen(true)}>Change</button></p> : <button class="link" onClick={() => setOpen(true)}>I do have this</button>}<Problem>{problem}</Problem></li>
  )
}

export function Match({ j }: { j: Job }) {
  const needs = needsOf(j), gaps = needs.filter(n => !n.have).sort((a, b) => Number(b.must) - Number(a.must)), met = needs.filter(n => n.have)
  if (needs.length === 0) return null
  return (
    <div class="match">
      {gaps.length > 0 && <><h4>Nothing you've said covers</h4><ul>{gaps.map(n => <Ask key={n.ask} j={j} n={n} />)}</ul></>}
      {met.length > 0 && <><h4>You have</h4><ul>{met.map(n => <Ask key={n.ask} j={j} n={n} />)}</ul></>}
    </div>
  )
}

export const YourFile = () => <p class="fine">If a form wants a {cv()}: <a href="/api/resume.docx" download>download yours</a>, a Word file.</p>
export function Hand({ j, name, wait, file }: { j: Job, name?: boolean, wait?: boolean, file?: boolean }) {
  const { run, busy, problem } = useAct(), form = toldOf(j)
  return (
    <div class="hand">{name && <h3><a href={`#/jobs/${j.id}`}>{j.company}</a>, {j.role}</h3>}<p>{wait ? <><b>Don't send this yet.</b> Your agent has stopped applying, and <a href="#/">Today</a> says why.</> : j.hand_over}</p>
      <div class="row">{!wait && <a class="button ink" href={j.url!} target="_blank" rel="noreferrer">Open the form</a>}<button disabled={busy} onClick={() => { void run('log', { job_id: j.id, kind: 'applied', text: 'You sent it yourself' }) }}>I sent it</button><button disabled={busy} onClick={() => { void run('decide', { job_id: j.id, say: 'Skip' }) }}>Skip</button></div>
      {file && !wait && <YourFile />}
      {form.length > 0 && <details open={!name}><summary>What to put, {form.length === 1 ? 'one answer' : `${form.length} answers`}</summary><dl class="right">{form.map(t => <div key={t.question}><dt>{t.question}</dt><dd><span>{t.answer}</span>{t.answer.length > 4 && <Copy text={t.answer} />}</dd></div>)}</dl></details>}
      <Problem>{problem}</Problem></div>
  )
}
export function Told({ j, open }: { j: Job, open?: boolean }) {
  const told = toldOf(j)
  return told.length === 0 || j.hand_over && !j.applied_at && j.stage === 'saved' ? null : <details class="told" open={open}><summary>What you told them</summary><dl class="right">{told.map(t => <div key={t.question}><dt>{t.question}</dt><dd>{t.answer}</dd></div>)}</dl></details>
}
