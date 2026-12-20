import { useState } from 'preact/hooks'
import { basicRank, STORY, tellsFloor } from '../src/basics.ts'
import { type Answer, monthDay, type Resume, useAct, useData, cv } from './lib.ts'
import type { Posted } from '../src/posted.ts'
import { Area, Field, formData, Loading, Problem } from './ui.tsx'

const whose = (a: Answer): string => `${a.said_by === 'you' ? 'You said so' : a.said_by === 'your agent\'s call' ? 'Your agent decided this, not you' : `From ${a.said_by === 'your resume' ? `your ${cv()}` : a.said_by}`}, ${monthDay(a.said_at)}${a.private ? '. Private' : ''}.`
function Row({ a, unsure }: { a: Answer, unsure?: boolean }) {
  const [changing, setChanging] = useState(false), [shown, setShown] = useState(false), { run, busy, problem } = useAct()
  const save = (answer: string, hide: boolean, note?: string) => { void run('save_answer', { question: a.question, answer, private: hide, about: a.about, ...(note === undefined ? {} : { note }) }).then((r) => { if (r) setChanging(false) }) }
  return (
    <li class={changing ? 'open' : ''}>
      <h3>{a.question}{a.about && <small>Only for {a.about}</small>}</h3>
      {changing ? <form onSubmit={(e) => { const d = formData(e); save(d.answer!, d.private === 'on', d.note ?? '') }}><Area label="Your answer, as it goes on forms" name="answer" defaultValue={a.answer} required rows={a.answer.length > STORY ? 7 : 2} /><Field label="Only for your agent" name="note" defaultValue={a.note ?? ''} hint="Never goes on a form. The least you'd take belongs here." /><label class="tick"><input type="checkbox" name="private" defaultChecked={a.private === 1} /> Keep it out of lists</label><p class="fine">{whose(a)}</p><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" disabled={busy} onClick={() => { void run('forget_answer', { id: a.id }) }}>Forget it</button><button type="button" class="plain" onClick={() => setChanging(false)}>Back</button></div></form>
        : <><div class="said"><p>{a.private && !shown ? <button class="link" onClick={() => setShown(true)}>Hidden. Show it</button> : a.answer}</p>{a.note && !(a.private && !shown) && <p class="fine">Only your agent sees: {a.note}</p>}{tellsFloor(a.question, a.answer) && <p class="leak">This tells an employer the least you'd take. Press Change and move that part to "Only for your agent".</p>}{unsure && <p class="fine">{whose(a)}</p>}</div>
          <div class="do">{unsure && <button class="small" disabled={busy} onClick={() => save(a.answer, a.private === 1)}>That's right</button>}<button class="link" aria-label={`Change: ${a.question}`} onClick={() => setChanging(true)}>Change</button></div></>}
      <Problem>{problem}</Problem>
    </li>
  )
}
function Group({ name, rows, unsure }: { name: string, rows: Answer[], unsure?: boolean }) {
  return rows.length === 0 ? null : <section class={unsure ? 'unsure' : ''}><h2>{name}</h2><ul class="answer-list">{rows.map(a => <Row key={a.id} a={a} {...(unsure ? { unsure } : {})} />)}</ul></section>
}

function YourResume({ resume }: { resume: Resume | null }) {
  const [mode, setMode] = useState<'shut' | 'read' | 'replace'>('shut'), { run, busy, problem } = useAct()
  const form = <form onSubmit={(e) => { void run('save_resume', { text: formData(e).text }).then((r) => { if (r) setMode('shut') }) }}><Area label="The text of it" name="text" required rows={10} hint={`Is it a PDF or a Word file? Give the file to your agent instead and say: save my ${cv()}.`} /><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button>{resume && <button type="button" class="plain" onClick={() => setMode('shut')}>Back</button>}</div></form>
  return (
    <section class="resume"><h2>Your {cv()}</h2>
      <p>{resume ? `Your agent judges jobs and fills in forms from this. Saved ${monthDay(resume.at)}${resume.by === 'you' ? '' : ' by your agent'}, ${resume.text.split(/\s+/).length.toLocaleString()} words.` : 'There\'s none here yet, so your agent judges jobs without it. Save it once and it has it in every chat.'}</p>
      {!resume || mode === 'replace' ? form : <div class="row"><button onClick={() => setMode(mode === 'read' ? 'shut' : 'read')}>{mode === 'read' ? 'Close it' : 'Read it'}</button><a class="button" href="/api/resume.docx" download>Download it</a><button onClick={() => setMode('replace')}>Replace it</button></div>}
      {resume && mode !== 'replace' && <p class="fine">It downloads as a Word file made from this text, for forms that want one. If you have a file of your own that you like better, send that.</p>}
      {resume && mode === 'read' && <div class="posting">{resume.text}</div>}
    </section>
  )
}

type Missing = { question: string, hint: string | null, private: boolean }
function Every({ missing }: { missing: Missing[] }) {
  const { run, busy, problem } = useAct()
  const send = async (e: Event) => { const d = formData(e); for (const [i, m] of missing.entries()) if (d[`q${i}`] && !await run('save_answer', { question: m.question, answer: d[`q${i}`], private: m.private })) return }
  return (
    <form class="inset every" onSubmit={(e) => { void send(e) }}>
      <h2>Still empty, and most forms ask</h2><p>Fill in what you like, once. {missing.some(m => m.private) && 'Your phone and address stay out of lists.'}</p>
      <div class="pair">{missing.map((m, i) => <Field key={m.question} label={m.question} name={`q${i}`} autocomplete={AUTO[m.question] ?? 'off'} {...(m.hint ? { hint: m.hint } : {})} />)}</div>
      <Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  )
}
const AUTO: Record<string, string> = { 'Full name': 'name', Email: 'email', Phone: 'tel', 'Street address': 'street-address', 'Zip code': 'postal-code', Country: 'country-name' }

function Profiles({ places, resume }: { places: Posted[], resume: Resume }) {
  const { run, busy, problem } = useAct(), [adding, setAdding] = useState(false), old = places.filter(p => p.behind)
  return (
    <section class="resume"><h2>Where it's posted</h2>
      <p>{places.length === 0 ? `LinkedIn, Indeed, Wellfound: add the sites that show your ${cv()}, and this tells you when one falls behind.` : old.length > 0 ? `Your ${cv()} changed ${monthDay(resume.at)}. ${old.length === 1 ? 'One site still shows' : `${old.length} sites still show`} the old one.` : `They all match your ${cv()}.`}</p>
      {places.length > 0 && <ul class="then">{places.map(p => <li key={p.name}><span>{p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.name}</a> : p.name}<span class="mute">{p.behind ? '. Shows the old one' : `. Matches, ${monthDay(p.at)}`}</span></span><span class="sites">{p.behind && <button class="link" disabled={busy} aria-label={`I updated ${p.name}`} onClick={() => { void run('posted_now', { name: p.name }) }}>I updated it</button>}<button class="link" disabled={busy} aria-label={`Remove ${p.name}`} onClick={() => { void run('posted_gone', { name: p.name }) }}>Remove</button></span></li>)}</ul>}
      {adding ? <form onSubmit={(e) => { const d = formData(e); void run('posted_now', { name: d.name, url: d.url }).then((r) => { if (r) setAdding(false) }) }}><p class="fine">Add a site once it shows your latest {cv()}.</p><Field label="Site" name="name" required /><Field label="Link to your profile, if you have it" name="url" type="url" /><div class="row"><button class="ink" disabled={busy}>Add it</button><button type="button" class="plain" onClick={() => setAdding(false)}>Back</button></div></form> : <div class="row"><button onClick={() => setAdding(true)}>Add a site</button></div>}
      <Problem>{problem}</Problem>
    </section>
  )
}

export function Answers() {
  const { data, error } = useData<{ answers: Answer[], missing: Missing[], resume: Resume | null, posted: Posted[] }>('/api/answers'), [text, setText] = useState(''), [adding, setAdding] = useState(false), { run, busy, problem } = useAct()
  const rows = data?.answers.filter(a => `${a.question} ${a.private ? '' : a.answer}`.toLowerCase().includes(text.toLowerCase()))
  const unsure = rows?.filter(a => a.said_by !== 'you' && a.said_by !== 'a draft you approved') ?? [], yours = rows?.filter(a => !unsure.includes(a) && a.about === null) ?? [], theirs = rows?.filter(a => !unsure.includes(a) && a.about !== null) ?? [], rank = (a: Answer) => basicRank(a.question)
  return (
    <main class="answers">
      <div class="head"><h1>Your answers</h1><button onClick={() => setAdding(!adding)}>Add one</button></div>
      <p class="lede">What you've told your agent about yourself. These words go on forms as they stand, so fix any that don't read well.</p>
      {adding && <form class="inset" onSubmit={(e) => { const d = formData(e); void run('save_answer', { question: d.question, answer: d.answer, private: d.private === 'on' }).then((r) => { if (r) setAdding(false) }) }}><Field label="Question, the way forms ask it" name="question" required /><Area label="Your answer" name="answer" required rows={3} /><label class="tick"><input type="checkbox" name="private" /> Keep it out of lists, like a phone number or address</label><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button></div></form>}
      <Problem>{error}</Problem>
      {data && <YourResume resume={data.resume} />}
      {data?.resume && <Profiles places={data.posted} resume={data.resume} />}
      {data && data.missing.length > 0 && <Every missing={data.missing} />}
      {!data ? <Loading /> : data.answers.length === 0 ? <p class="mute">The rest shows up here as you answer your agent's questions.</p> : <><input type="search" class="search" aria-label="Search your answers" placeholder="Search your answers" value={text} onInput={e => setText(e.currentTarget.value)} />{rows!.length === 0 && <p class="mute">No answer has that in it.</p>}
        <Group name={unsure.length === 1 ? 'Your agent filled this one in. Is it right?' : 'Your agent filled these in. Are they right?'} rows={unsure} unsure />
        <Group name="The usual questions, answered" rows={yours.filter(a => rank(a) < Infinity).sort((a, b) => rank(a) - rank(b))} />
        <Group name="Asked now and then" rows={yours.filter(a => rank(a) === Infinity && a.answer.length <= STORY)} />
        <Group name="Stories and longer answers" rows={yours.filter(a => rank(a) === Infinity && a.answer.length > STORY)} />
        <Group name="Written for one company" rows={theirs} /></>}
    </main>
  )
}
