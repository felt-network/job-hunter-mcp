import { useEffect, useRef, useState } from 'preact/hooks'
import { agreedTo, toldOf } from '../src/basics.ts'
import type { ByText, Need } from '../src/hunt.ts'
import { clock, dateKey, type Job, payFor, type State, useAct, cv } from './lib.ts'
import { Answers, Copy, Field, formData, Problem } from './ui.tsx'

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
const BLANKS = /\[([^\]]+)\]/g
const label = (blank: string): string => blank[0]!.toUpperCase() + blank.slice(1)
type Typing = { from: string, words: string, said: Record<string, string> }
const typingAt = (id: number): string => `text-${id}`
const typed = (id: number, from: string): Typing => {
  try { const t = JSON.parse(localStorage.getItem(typingAt(id)) ?? 'null') as Typing | null; if (t?.from === from) return t } catch { return { from, words: from, said: {} } }
  return { from, words: from, said: {} }
}
const keepTyped = (id: number, t: Typing): void => { try { localStorage.setItem(typingAt(id), JSON.stringify(t)) } catch { return } }
function TextThem({ j, t, name, now, onSettled, pay, listed }: { j: Job, t: ByText, name?: boolean, now: string, onSettled?: (j: Job, how: 'sent' | 'passed') => void, pay: string | null, listed: boolean }) {
  const { run, busy, problem } = useAct(), [typing, setTyping] = useState(() => typed(j.id, t.words)), { words, said } = typing, [missing, setMissing] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null), blanks = [...new Set([...words.matchAll(BLANKS)].map(m => m[1]!))], full = words.replace(BLANKS, (m, b: string) => said[b]?.trim() || m), empty = blanks.find(b => !said[b]?.trim())
  const type = (more: Partial<Typing>) => { const next = { ...typing, ...more }; setTyping(next); keepTyped(j.id, next); setMissing(null) }, gaps = needsOf(j).filter(n => !n.have).map(n => n.ask).slice(0, 2)
  useEffect(() => { if (typing.from !== t.words) setTyping(typed(j.id, t.words)) }, [t.words])
  const went = (how: 'yes' | 'not_yet' | 'no') => { void run('text_went', { id: j.id, how }).then((r) => { if (r && how !== 'not_yet') onSettled?.(j, how === 'yes' ? 'sent' : 'passed') }) }
  const was = useRef(t.opened_at)
  useEffect(() => { if (t.opened_at && !was.current) box.current!.scrollIntoView({ block: 'center' }); was.current = t.opened_at }, [t.opened_at])
  const head = name && <><h3><a href={`#/jobs/${j.id}`}>{j.role}</a>, {j.company}</h3><p class="fine">{[j.place && listed ? `${j.place}, one of the places you gave` : j.place, pay].filter(Boolean).join('. ')}</p></>
  if (t.opened_at) return (
    <div class="hand texts" ref={box} role="status">{head}<h4>Did you send it to {t.name}?</h4><p>It was opened in your texts at {clock(t.opened_at)}.</p><blockquote>{t.words}</blockquote>
      <div class="row"><button class="ink" disabled={busy} onClick={() => went('yes')}>Yes, I sent it</button><button disabled={busy} onClick={() => went('not_yet')}>Not yet</button></div><button class="link tall" disabled={busy} onClick={() => went('no')}>I decided not to</button>
      <Problem>{problem}</Problem></div>
  )
  const open = (e: MouseEvent) => {
    if (empty) { e.preventDefault(); setMissing(empty); box.current!.querySelector<HTMLInputElement>(`[name="b${blanks.indexOf(empty)}"]`)!.focus(); return }
    void run('text_opened', { id: j.id, words: full })
  }
  return (
    <div class="hand texts" ref={box}>{head}{name && j.fit_why && <p>{j.fit_why}</p>}<h4>Apply with one text</h4><p>{j.hand_over}</p>
      {blanks.map((b, i) => <Field key={b} label={label(b)} name={`b${i}`} autocomplete="off" value={said[b] ?? ''} onInput={(e) => { type({ said: { ...said, [b]: e.currentTarget.value } }) }} hint={<>{missing === b ? 'The text needs this first. ' : ''}{'It\'s in '}<a href={j.url!} target="_blank" rel="noreferrer">their ad</a>.</>} {...(missing === b ? { 'aria-invalid': true } : {})} />)}
      <div class="field"><label for={`t${j.id}`}>Your text to {t.name}. Change anything you like.</label><textarea id={`t${j.id}`} rows={6} value={full} onInput={(e) => { type({ words: e.currentTarget.value, said: {} }) }} />{gaps.length > 0 && <small>The ad also mentions {gaps.join(' and ')}. If that's you, say so here.</small>}</div>
      <div class="row"><a class="button ink" href={`sms:${t.to.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(full)}`} onClick={open}>Open it in my texts</a><button disabled={busy} onClick={() => { void run('decide', { job_id: j.id, say: 'Skip' }).then((r) => { if (r) onSettled?.(j, 'passed') }) }}>Not for me</button></div>
      <p class="fine">It goes to {t.name} at {t.to}, from your own phone, and you press send.<span class="on-computer"> On a computer, copy it: <Copy text={full} /></span></p>
      <p class="fine">{t.seen_open && dateKey(t.seen_open) === dateKey(now) && 'The ad was still open today. '}<a href={j.url!} target="_blank" rel="noreferrer">Read their ad</a></p>
      <Problem>{problem}</Problem></div>
  )
}
export function Hand({ j, name, wait, file, s, onSettled }: { j: Job & { changed?: string | null }, name?: boolean, wait?: boolean, file?: boolean, s: State, onSettled?: (j: Job, how: 'sent' | 'passed') => void }) {
  if (j.by_text && !wait) return <TextThem j={j} t={JSON.parse(j.by_text) as ByText} now={s.now} pay={payFor(j, s.rules)} listed={s.rules.places.length > 1 && s.rules.places.some(x => x.toLowerCase() === j.place?.toLowerCase())} {...(name ? { name } : {})} {...(onSettled ? { onSettled } : {})} />
  return <ByForm j={j} {...(name ? { name } : {})} {...(wait ? { wait } : {})} {...(file ? { file } : {})} />
}
const heading = (form: { theirs?: boolean | undefined }[]): string => {
  const write = form.filter(t => t.theirs).length, put = form.length - write
  if (write) return put ? `What to put: ${put} ready, ${write} for you to write` : `What to write, ${write === 1 ? 'one answer' : `${write} answers`}`
  return `What to put, ${put === 1 ? 'one answer' : `${put} answers`}`
}
function ByForm({ j, name, wait, file }: { j: Job & { changed?: string | null }, name?: boolean, wait?: boolean, file?: boolean }) {
  const { run, busy, problem } = useAct(), form = toldOf(j)
  return (
    <div class="hand">{name && <h3><a href={`#/jobs/${j.id}`}>{j.company}</a>, {j.role}</h3>}<p>{wait ? <><b>Don't send this yet.</b> Your agent has stopped applying, and <a href="#/">Today</a> says why.</> : j.hand_over}</p>{j.changed && !wait && <p class="doubt"><b>Their posting changed since this was saved.</b> {j.changed}</p>}
      <div class="row">{!wait && <a class="button ink" href={j.url!} target="_blank" rel="noreferrer">Open the form</a>}<button disabled={busy} onClick={() => { void run('log', { job_id: j.id, kind: 'applied', text: 'You sent it yourself' }) }}>I sent it</button><button disabled={busy} onClick={() => { void run('decide', { job_id: j.id, say: 'Skip' }) }}>Skip</button></div>
      {file && !wait && <YourFile />}
      {form.length > 0 && <details open={!name}><summary>{heading(form)}</summary><Answers form={form} /></details>}
      <Problem>{problem}</Problem></div>
  )
}
export function Told({ j, open }: { j: Job, open?: boolean }) {
  const told = toldOf(j), agreed = told.filter(agreedTo), said = told.filter(t => !agreedTo(t))
  if (told.length === 0 || (j.hand_over && !j.applied_at && j.stage === 'saved')) return null
  return (
    <details class="told" open={open}><summary>What you told them</summary>
      {said.length > 0 && <dl class="right">{said.map(t => <div key={t.question}><dt>{t.question}</dt><dd>{t.answer}</dd></div>)}</dl>}
      {agreed.length > 0 && <><h4>Agreed to in your name</h4><dl class="right">{agreed.map(t => <div key={t.question}><dt>{t.question}</dt><dd>{t.answer}</dd></div>)}</dl></>}
    </details>
  )
}
