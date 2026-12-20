import { useEffect, useRef, useState } from 'preact/hooks'
import { aboutThem, atLength } from '../src/text.ts'
import { toldOf } from '../src/basics.ts'
import { clock, type Job, since, type State, useAct } from './lib.ts'
import { Answers, Copy, Problem } from './ui.tsx'

export type Done = { id: number, question: string, answer: string, reply?: { job: Job, to: string } }
const SLOW_MS = 15 * 60_000, CHECKED_MS = 45 * 60_000
export const tooSlow = (r: State['to_send'][number], now: string): boolean => Date.parse(now) - Date.parse(r.answered_at!) > (r.unsure ? CHECKED_MS : SLOW_MS)
const shortChoices = (a: State['asks'][number]): boolean => { const c = a.choices ? JSON.parse(a.choices) as string[] : []; return c.length > 0 && c.length <= 4 && c.every(x => x.length <= 18) && c.join('').length <= 40 }
const ROW = { tap: 170, typed: 110, why: 130 }
export const isQuick = (a: State['asks'][number]): boolean => a.kind === 'question' && a.said.length === 0 && a.why.length <= ROW.why && (a.choices === null ? a.question.length <= ROW.typed && !atLength(a.question) : a.question.length <= ROW.tap && shortChoices(a))
export function AskCard({ a, now, here, quick, fold, note, among = 'asks', onDone }: { a: State['asks'][number], now: string, here?: boolean, quick?: boolean, fold?: boolean, note?: string, among?: string, onDone: (d: Done) => void }) {
  const { run, busy, problem } = useAct(), [text, setText] = useState(''), [own, setOwn] = useState(false)
  const at = [...new Set(a.jobs.map(j => j.company))], only = a.kind === 'question' && at.length === 1 && aboutThem(a.question, at[0]!) ? at[0]! : null
  const ready = a.kind === 'question' && a.jobs.length === 1 && a.jobs[0]!.hand_over !== null && a.jobs[0]!.told !== null ? a.jobs[0]! : null
  const choices = a.choices ? JSON.parse(a.choices) as string[] : null, plain = choices !== null && a.kind === 'question'
  const answer = (t: string) => { void run('answer_ask', { id: a.id, answer: t }).then((r) => { if (r) onDone({ id: a.id, question: a.question, answer: t }) }) }
  const names = a.jobs.map((j, i) => <>{i > 0 && (i === a.jobs.length - 1 ? ' and ' : ', ')}<a href={`#/jobs/${j.id}`}>{j.company}</a>{at.length < a.jobs.length && a.jobs.some(x => x.id !== j.id && x.company === j.company) && ` (${j.role})`}</>), drop = <button class="link" onClick={() => { void run('drop_ask', { id: a.id }) }}>Skip this question</button>
  const places = at.map((c, i) => <>{i > 0 && (i === at.length - 1 ? ' and ' : ', ')}<a href={`#/jobs/${a.jobs.find(j => j.company === c)!.id}`}>{c}</a></>)
  const line = <form class="row" onSubmit={(e) => { e.preventDefault(); answer(text) }}><input aria-labelledby={`ask${a.id}`} value={text} onInput={e => setText(e.currentTarget.value)} required autocomplete="off" /><button class={quick ? '' : 'ink'} disabled={busy}>{quick ? 'Save' : 'Answer'}</button></form>
  if (quick) return (
    <li class="quick"><h3 id={`ask${a.id}`}>{a.question}</h3>
      {choices && !own ? <div class="row" role="group" aria-labelledby={`ask${a.id}`}>{choices.map(c => <button disabled={busy} onClick={() => answer(c)}>{c}</button>)}</div> : line}
      <p class="fine">{a.jobs.length > 0 && !a.stops && <>{a.jobs.length > 2 ? places : names}. </>}{a.why}</p><p class="fine ways">{choices && !own && <button class="link" onClick={() => setOwn(true)}>Answer in my words</button>}{!a.stops && drop}</p><Problem>{problem}</Problem></li>
  )
  const body = (
    <>
      {a.first && <p><b>Answer soon. {a.first}</b></p>}
      {a.said.length > 0 ? <><p>You've said since:</p><ul class="said">{a.said.map(x => <li>{x.question}: <b>{x.answer}</b></li>)}</ul><p><button disabled={busy} onClick={() => { void run('drop_ask', { id: a.id }) }}>That covers it</button></p></> : <p>{a.why}</p>}
      {choices && !own
        ? <div class="row" role="group" aria-labelledby={`ask${a.id}`}>{choices.map(c => <button disabled={busy} onClick={() => answer(c)}>{c}</button>)}{plain && <button class="plain" onClick={() => setOwn(true)}>Answer in my words</button>}</div>
        : atLength(a.question) ? <form class="long" onSubmit={(e) => { e.preventDefault(); answer(text) }}><textarea aria-labelledby={`ask${a.id}`} rows={2} value={text} onInput={e => setText(e.currentTarget.value)} required /><div class="row"><button class="ink" disabled={busy}>Save it</button></div></form>
        : line}
      {ready && <details class="notes" open={!fold}><summary>What goes to {ready.company}</summary><Answers form={toldOf(ready)} /></details>}
      <Problem>{problem}</Problem>
      <p class="fine">{only && `This goes to ${only} and nobody else. `}{!here && a.jobs.length > 2 ? <span class="co">For {a.jobs.length} jobs, at {places}. </span> : !here && a.jobs.length > 0 && <span class="co">{a.kind === 'sent_unasked' ? 'About ' : a.jobs.some(j => j.stage === 'saved') ? 'Holding up ' : 'For '}{names}. </span>}Asked {since(a.asked_at, now) === 'just now' ? 'just now' : `${since(a.asked_at, now)} ago`}. {drop}</p>
    </>
  )
  if (fold) return <li class="fold"><details name={among}><summary><h3 id={`ask${a.id}`}>{a.question}</h3>{note ? <span class="fine"><b>{note}</b></span> : at.length > 0 && !(at.length === 1 && a.question.includes(at[0]!)) && <span class="fine">{at.length > 2 ? `${at[0]} and ${at.length - 1} more` : at.join(' and ')}</span>}</summary>{body}</details></li>
  return <li class="ask"><h3 id={`ask${a.id}`}>{a.question}</h3>{body}</li>
}

export function Gone({ d, s, onUndo, quiet }: { d: Done, s: State, onUndo: () => void, quiet?: boolean }) {
  const { run, busy, problem } = useAct(), to = d.reply!.to, left = s.to_send.find(r => r.id === d.id), went = s.went.find(w => w.id === d.id), slow = left !== undefined && tooSlow(left, s.now), checking = left?.unsure === true && !slow
  const card = useRef<HTMLLIElement>(null)
  useEffect(() => { if (!quiet) card.current!.scrollIntoView({ block: 'nearest' }) }, [])
  return <li ref={card} class={slow && s.listening ? 'ask' : 'ask gone'} role="status"><h3>{went ? `Sent to ${to}, ${clock(went.at)}` : !s.listening ? `Your reply to ${to} hasn't gone yet` : slow ? `Your reply to ${to} ${left.unsure ? 'may not have gone' : 'still hasn\'t gone'}` : checking ? `Checking whether your reply to ${to} went` : `Sending your reply to ${to}`}</h3>
    {!went && <p>{!s.listening ? 'You approved it. It goes the next time your agent runs. If it hasn\'t gone in a day, it comes back here.' : slow ? `Your agent was told, and hasn't said that it went. ${left.unsure ? 'Look in your sent mail. If it isn\'t there, send it yourself.' : 'You can send it yourself.'}` : checking ? 'Your agent picked it up and never said it went. It looks in your sent mail before it does anything else, so it doesn\'t go twice.' : 'It goes in a few seconds. This changes to Sent once it has.'}</p>}
    <details class="notes"><summary>{went ? 'What you sent' : 'What it says'}</summary><blockquote>{d.answer}</blockquote></details>
    {left && (slow || left.unsure || !left.has_it) && <div class="row">
      {slow && <Copy text={d.answer} label="Copy it" kind="ink" />}
      {(left.unsure || slow) && <button disabled={busy} onClick={() => { void run('log', { job_id: d.reply!.job.id, kind: 'answered', text: `This went: ${d.answer}` }) }}>It's been sent</button>}
      {!left.has_it && <button class={slow ? 'plain' : ''} disabled={busy} onClick={() => { void run('reopen_ask', { id: d.id }).then((r) => { if (r) onUndo() }) }}>{left.unsure ? 'Don\'t send it' : 'Undo'}</button>}
    </div>}<Problem>{problem}</Problem></li>
}
export function Answered({ d, onUndo }: { d: Done, onUndo: () => void }) {
  const { run, busy, problem } = useAct()
  return <li class="done" role="status"><p>{d.question} <b>{d.answer}</b></p><button class="link" disabled={busy} onClick={() => { void run('reopen_ask', { id: d.id }).then((r) => { if (r) onUndo() }) }}>Undo</button><Problem>{problem}</Problem></li>
}
