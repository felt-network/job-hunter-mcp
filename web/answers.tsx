import { useState } from 'preact/hooks'
import { type Answer, monthDay, useAct, useData } from './lib.ts'
import { Area, Field, formData, Loading, Problem } from './ui.tsx'

function Row({ a }: { a: Answer }) {
  const [mode, setMode] = useState<'read' | 'change'>('read'), [shown, setShown] = useState(false), { run, busy, problem } = useAct()
  return (
    <li>
      <h2>{a.question}</h2>
      {mode === 'read' ? <><p class="said">{a.private && !shown ? <button class="link" onClick={() => setShown(true)}>Hidden. Show it</button> : a.answer}</p><p class="fine">{a.said_by === 'you' ? 'You said so' : `From ${a.said_by}`}, {monthDay(a.said_at)}{a.private ? '. Private' : ''}. <button class="link" onClick={() => setMode('change')}>Change</button> <button class="link" disabled={busy} onClick={() => { void run('forget_answer', { id: a.id }) }}>Forget it</button></p></>
        : <form onSubmit={(e) => { const d = formData(e); void run('save_answer', { question: a.question, answer: d.answer, private: d.private === 'on' }).then((r) => { if (r) setMode('read') }) }}><Area label="Your answer" name="answer" defaultValue={a.answer} required rows={3} /><label class="tick"><input type="checkbox" name="private" defaultChecked={a.private === 1} /> Keep it out of lists</label><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => setMode('read')}>Back</button></div></form>}
      <Problem>{problem}</Problem>
    </li>
  )
}

type Missing = { question: string, hint: string | null, private: boolean }
function Every({ missing }: { missing: Missing[] }) {
  const { run, busy, problem } = useAct()
  const send = async (e: Event) => { const d = formData(e); for (const [i, m] of missing.entries()) if (d[`q${i}`] && !await run('save_answer', { question: m.question, answer: d[`q${i}`], private: m.private })) return }
  return (
    <form class="inset every" onSubmit={(e) => { void send(e) }}>
      <h2>Nearly every form asks {missing.length === 1 ? 'this' : 'these'}</h2><p>Fill in what you like, once. {missing.some(m => m.private) && 'Your phone and address stay out of lists.'}</p>
      <div class="pair">{missing.map((m, i) => <Field key={m.question} label={m.question} name={`q${i}`} autocomplete={AUTO[m.question] ?? 'off'} {...(m.hint ? { hint: m.hint } : {})} />)}</div>
      <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  )
}
const AUTO: Record<string, string> = { 'Full name': 'name', Email: 'email', Phone: 'tel', 'Street address': 'street-address', 'Zip code': 'postal-code', Country: 'country-name' }

export function Answers() {
  const { data, error } = useData<{ answers: Answer[], missing: Missing[] }>('/api/answers'), [text, setText] = useState(''), [adding, setAdding] = useState(false), { run, busy, problem } = useAct()
  const rows = data?.answers.filter(a => `${a.question} ${a.private ? '' : a.answer}`.toLowerCase().includes(text.toLowerCase()))
  return (
    <main class="answers">
      <div class="head"><h1>Your answers</h1><button onClick={() => setAdding(!adding)}>Add one</button></div>
      <p class="lede">What you've told your agent about yourself. It fills in forms from here, word for word, and doesn't ask you the same thing twice. If something is wrong, change it here.</p>
      {adding && <form class="inset" onSubmit={(e) => { const d = formData(e); void run('save_answer', { question: d.question, answer: d.answer, private: d.private === 'on' }).then((r) => { if (r) setAdding(false) }) }}><Field label="Question, the way forms ask it" name="question" required /><Area label="Your answer" name="answer" required rows={3} /><label class="tick"><input type="checkbox" name="private" /> Keep it out of lists, like a phone number or address</label><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button></div></form>}
      <Problem>{error}</Problem>
      {data && data.missing.length > 0 && <Every missing={data.missing} />}
      {!data ? <Loading /> : data.answers.length === 0 ? <p class="mute">The rest shows up here as you answer your agent's questions.</p> : <><input type="search" class="search" aria-label="Search your answers" placeholder="Search your answers" value={text} onInput={e => setText(e.currentTarget.value)} /><ul class="answer-list">{rows!.map(a => <Row key={a.id} a={a} />)}</ul></>}
    </main>
  )
}
