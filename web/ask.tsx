import { useState } from 'preact/hooks'
import { aboutThem, atLength } from '../src/text.ts'
import { since, type State, useAct } from './lib.ts'
import { Problem } from './ui.tsx'

export type Done = { id: number, question: string, answer: string }
export function AskCard({ a, now, here, onDone }: { a: State['asks'][number], now: string, here?: boolean, onDone: (d: Done) => void }) {
  const { run, busy, problem } = useAct(), [text, setText] = useState(''), [own, setOwn] = useState(false)
  const at = [...new Set(a.jobs.map(j => j.company))], only = a.kind === 'question' && at.length === 1 && aboutThem(a.question, at[0]!) ? at[0]! : null
  const choices = a.choices ? JSON.parse(a.choices) as string[] : null, plain = choices !== null && a.kind === 'question'
  const answer = (t: string) => { void run('answer_ask', { id: a.id, answer: t }).then((r) => { if (r) onDone({ id: a.id, question: a.question, answer: t }) }) }
  return (
    <li class="ask">
      <h3 id={`ask${a.id}`}>{a.question}</h3>
      {a.said.length > 0 ? <><p>You've said since:</p><ul class="said">{a.said.map(x => <li>{x.question}: <b>{x.answer}</b></li>)}</ul><p><button disabled={busy} onClick={() => { void run('drop_ask', { id: a.id }) }}>That covers it</button></p></> : <p>{a.why}</p>}
      {choices && !own
        ? <div class="row" role="group" aria-labelledby={`ask${a.id}`}>{choices.map(c => <button disabled={busy} onClick={() => answer(c)}>{c}</button>)}{plain && <button class="plain" onClick={() => setOwn(true)}>Say it my way</button>}</div>
        : atLength(a.question) ? <form class="long" onSubmit={(e) => { e.preventDefault(); answer(text) }}><textarea aria-labelledby={`ask${a.id}`} rows={2} value={text} onInput={e => setText(e.currentTarget.value)} required /><div class="row"><button class="ink" disabled={busy}>Save it</button></div></form>
        : <form class="row" onSubmit={(e) => { e.preventDefault(); answer(text) }}><input aria-labelledby={`ask${a.id}`} value={text} onInput={e => setText(e.currentTarget.value)} required autocomplete="off" /><button class="ink" disabled={busy}>Answer</button></form>}
      <Problem>{problem}</Problem>
      <p class="fine">{only && `This goes to ${only} and nobody else. `}{!here && a.jobs.length > 0 && <span class="co">{a.kind === 'sent_unasked' ? 'About ' : a.jobs.some(j => j.stage === 'saved') ? 'Holding up ' : 'For '}{a.jobs.map((j, i) => <>{i > 0 && (i === a.jobs.length - 1 ? ' and ' : ', ')}<a href={`#/jobs/${j.id}`}>{j.company}</a></>)}. </span>}Asked {since(a.asked_at, now) === 'just now' ? 'just now' : `${since(a.asked_at, now)} ago`}. <button class="link" onClick={() => { void run('drop_ask', { id: a.id }) }}>Not answering this</button></p>
    </li>
  )
}

export function Answered({ d, onUndo }: { d: Done, onUndo: () => void }) {
  const { run, busy, problem } = useAct()
  return <li class="done" role="status"><p>{d.question} <b>{d.answer}</b></p><button class="link" disabled={busy} onClick={() => { void run('reopen_ask', { id: d.id }).then((r) => { if (r) onUndo() }) }}>Undo</button><Problem>{problem}</Problem></li>
}
