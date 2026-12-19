import { useState } from 'preact/hooks'
import { toldOf } from '../src/basics.ts'
import type { Need } from '../src/hunt.ts'
import { type Job, useAct } from './lib.ts'
import { formData, Problem } from './ui.tsx'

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

export function Told({ j, open }: { j: Job, open?: boolean }) {
  const told = toldOf(j)
  return told.length === 0 ? null : <details class="told" open={open}><summary>What you told them</summary><dl class="right">{told.map(t => <div key={t.question}><dt>{t.question}</dt><dd>{t.answer}</dd></div>)}</dl></details>
}
