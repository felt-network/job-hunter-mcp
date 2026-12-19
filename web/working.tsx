import { Curve, Flow, Rates, Weeks } from './charts.tsx'
import { useState } from 'preact/hooks'
import { count, type Insights, shortDay, type State, useAct, useData } from './lib.ts'
import { Area, formData, Loading, Problem } from './ui.tsx'

const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`

function First({ title, titles }: { title: string, titles: string[] }) {
  const { run, busy, problem } = useAct(), [was, setWas] = useState<string[] | null>(null)
  if (was) return <p role="status">{title} is first in your titles now. Your agent looks for those before the rest. <button class="link" disabled={busy} onClick={() => { void run('rules', { titles: was }).then((r) => { if (r) setWas(null) }) }}>Undo</button></p>
  if (titles[0] === title) return null
  return <><div class="row"><button class="ink" disabled={busy} onClick={() => { void run('rules', { titles: [title, ...titles.filter(t => t !== title)] }).then((r) => { if (r) setWas(titles) }) }}>Put {title} first</button></div><Problem>{problem}</Problem></>
}

type Talk = Insights['talks'][number]
const ends = (t: Talk): string => (t.end === 'offer' ? 'An offer' : t.end === 'no' ? (t.days === null ? 'They said no' : t.days === 0 ? 'No, the same day' : `No, ${count(t.days, 'day')} later`) : t.end === 'stopped' ? 'You stopped' : t.end === 'quiet' ? 'Went quiet' : 'Still going')
function TalkRow({ t }: { t: Talk }) {
  const { run, busy, problem } = useAct(), [adding, setAdding] = useState(false)
  return (
    <li>
      <p class="talk"><span><a href={`#/jobs/${t.job_id}`}>{t.company}</a> <span class="mute">{shortDay(t.at).split(', ').at(-1)}{t.times > 1 && `, ${count(t.times, 'talk')}`}</span></span>{t.end === 'offer' ? <b>{ends(t)}</b> : <span class="mute">{ends(t)}</span>}</p>
      {t.asked ? <details><summary>What they asked</summary><ul>{t.asked.split('\n').filter(l => l.trim()).map(l => <li>{l}</li>)}</ul></details>
        : adding ? <form onSubmit={(e) => { void run('they_asked', { job_id: t.job_id, asked: formData(e).asked }) }}><Area label={`What did ${t.company} ask?`} name="asked" required hint="One on each line. Say if one was hard." /><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => setAdding(false)}>Back</button></div></form>
          : <button class="link" onClick={() => setAdding(true)}>Add what they asked</button>}
    </li>
  )
}
const SHOWN = 5
function Talks({ all }: { all: Talk[] }) {
  const first = all.length === SHOWN + 1 ? all.length : SHOWN, n = (e: Talk['end']) => all.filter(t => t.end === e).length, parts = [n('offer') && `${n('offer')} made an offer`, n('no') && `${n('no')} said no`, n('quiet') && `${n('quiet')} went quiet`, n('stopped') && `you stopped ${n('stopped')}`, n('open') && `${n('open')} still going`].filter(Boolean)
  return (
    <section aria-labelledby="talks"><h2 id="talks">After you talk to them</h2>
      <p>{count(all.length, 'company', 'companies')}: {parts.join(', ')}. {all.some(t => t.asked === null) && 'What one asks, the next often asks too. Write it down here, and your notes for the next interview are made from it.'}</p>
      <ul class="talks">{all.slice(0, first).map(t => <TalkRow key={t.job_id} t={t} />)}</ul>
      {all.length > first && <details><summary>The other {all.length - first}</summary><ul class="talks">{all.slice(first).map(t => <TalkRow key={t.job_id} t={t} />)}</ul></details>}
    </section>
  )
}

function finding(i: Insights): [string, string | null, string | null] {
  const calls = i.rates.groups.flatMap(g => g.rates.map(r => ({ ...r, by: g.by }))), all = i.rates.overall
  const best = calls.filter(r => r.call === 'better').sort((a, b) => b.low - a.low)[0], worst = calls.filter(r => r.call === 'worse').sort((a, b) => a.high - b.high)[0]
  const name = (r: typeof calls[number]) => (r.by === 'Title' ? (r.label === 'Other titles' ? 'Titles outside your list' : `${r.label} roles`) : r.by === 'Where you found it' ? `Jobs from ${/^linkedin/i.test(r.label) ? 'LinkedIn' : r.label.toLowerCase()}` : r.by === 'Pay' ? `Jobs where pay ${r.label.toLowerCase()}` : r.by.startsWith('How old') ? `Jobs ${r.label.toLowerCase()} you applied` : r.by.startsWith('Your agent') ? `Jobs your agent called ${r.label === 'A stretch' ? 'a stretch' : `a ${r.label.toLowerCase()}`}` : `${r.label} jobs`)
  const against = (r: typeof calls[number]) => `A person wrote back on ${r.hits} of ${r.n.toLocaleString()}, against ${(all.hits - r.hits).toLocaleString()} of ${(all.n - r.n).toLocaleString()} for everything else.`
  if (best) return [`${name(best)} are working best.`, `${against(best)} Send more of those.`, best.by === 'Title' && best.label !== 'Other titles' ? best.label : null]
  if (worst) return [`${name(worst)} aren't working.`, `${against(worst)} Put the time somewhere else.`, null]
  const over = i.talks.filter(t => t.end !== 'open')
  if (over.length >= 5 && !over.some(t => t.end === 'offer')) return ['The interviews are the part to work on.', `You've talked to ${i.talks.length} companies. ${over.length} are finished, and none made an offer yet. Being ready for what they ask may do more for you now than sending more.`, null]
  const lead = calls.filter(r => r.call === 'ahead').sort((a, b) => (a.more ?? 999) - (b.more ?? 999))[0]
  if (lead) return [`${name(lead)} are ahead, but it could be luck.`, `${against(lead)}${lead.more === null ? '' : ` If that holds, about ${lead.more} more would settle it.`}`, lead.by === 'Title' && lead.label !== 'Other titles' ? lead.label : null]
  return [all.call === 'few' ? 'It\'s too early to say what\'s working.' : 'No title, source or pay band stands out yet.', null, null]
}

export function Working({ s }: { s: State }) {
  const { data: i, error } = useData<Insights>('/api/insights')
  if (!i) return <main><h1>What's working</h1><Problem>{error}</Problem>{!error && <Loading />}</main>
  if (i.sent === 0) return <main><h1>What's working</h1><p class="lede">This page fills in once applications go out. It needs about 20 that are at least two weeks old before it will compare anything.</p>{i.talks.length > 0 && <Talks all={i.talks} />}</main>
  const o = i.rates.overall, [found, why, title] = finding(i)
  return (
    <main class="working">
      <h1>{found}</h1>
      {why && <p class="lede">{why}</p>}
      {title && <First title={title} titles={s.rules.titles} />}
      <p class={why ? 'sum' : 'lede'}>{count(i.sent, 'application')}. {i.heard.toLocaleString()} got any answer, {i.forward.toLocaleString()} got a person to write back, {i.interviews.toLocaleString()} reached an interview{i.offers > 0 ? `, ${count(i.offers, 'offer')}` : ''}.</p>
      <section aria-labelledby="flow"><h2 id="flow">Where they all went</h2><Flow flow={i.flow} /></section>
      {i.talks.length > 0 && <Talks all={i.talks} />}
      <section aria-labelledby="curve"><h2 id="curve">When to stop waiting</h2>
        {i.curve.most !== null ? <><p>{i.curve.half === i.curve.most ? `Nearly all your replies come by day ${i.curve.most}.` : `Half your replies come by day ${i.curve.half}, and nine in ten by day ${i.curve.most}.`} After that, count it as a no and spend the energy elsewhere.</p><Curve curve={i.curve} /></>
          : <p>You have {count(i.curve.replies, 'reply', 'replies')} so far. At 10, this shows how long replies to you really take. Until then, {i.quiet_after} days counts as quiet.</p>}</section>
      <section aria-labelledby="rates"><h2 id="rates">What gets a person to write back</h2>
        {o.call === 'few' ? <p>{i.rates.old === 0 ? 'None of your applications are' : `Only ${count(i.rates.old, 'application is', 'applications are')}`} {i.rates.window} days old yet. Comparing groups before there are 20 would be guessing.</p> : <>
          <p>Only applications at least {i.rates.window} days old count here, and only answers that came within those {i.rates.window} days, so new ones don't drag anything down. Overall it's {pct(o.rate)}, the upright line. Each bar is the range the true rate probably sits in.</p>
          <div class="rate-grid">{i.rates.groups.map(g => <Rates g={g} base={o.rate} />)}</div></>}</section>
      <section aria-labelledby="weeks"><h2 id="weeks">Week by week</h2><Weeks weeks={i.weeks} /></section>
    </main>
  )
}
