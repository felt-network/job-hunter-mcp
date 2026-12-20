import { Curve, Flow, Rates, Weeks } from './charts.tsx'
import { useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { endsAt, USUAL } from '../src/insights.ts'
import { Practice } from './meeting.tsx'
import { atTime, clock, count, daysSince, dayWord, type Insights, lower, monthDay, shortDay, type State, useAct, useData } from './lib.ts'
import { Area, formData, Loading, Problem } from './ui.tsx'

const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`

function First({ title, titles }: { title: string, titles: string[] }) {
  const { run, busy, problem } = useAct(), [was, setWas] = useState<string[] | null>(null)
  if (was) return <p role="status">{title} is first in your titles now. Your agent looks for those before the rest. <button class="link" disabled={busy} onClick={() => { void run('rules', { titles: was }).then((r) => { if (r) setWas(null) }) }}>Undo</button></p>
  if (titles[0] === title) return null
  return <><div class="row"><button class="ink" disabled={busy} onClick={() => { void run('rules', { titles: [title, ...titles.filter(t => t !== title)] }).then((r) => { if (r) setWas(titles) }) }}>Put {title} first</button></div><Problem>{problem}</Problem></>
}

type Talk = Insights['talks'][number]
const ends = (t: Talk): string => (t.end === 'offer' ? 'An offer' : t.end === 'no' ? (t.days === null ? 'They said no' : t.days === 0 ? 'No, the same day' : `No, ${count(t.days, 'day')} later`) : t.end === 'stopped' ? 'You stopped' : t.end === 'quiet' ? 'Went quiet' : 'No answer yet')
function TalkRow({ t, fresh, next }: { t: Talk, fresh: boolean, next?: string }) {
  const { run, busy, problem } = useAct(), [adding, setAdding] = useState(false)
  return (
    <li>
      <p class="talk"><span><a href={`#/jobs/${t.job_id}`}>{t.company}</a> <span class="mute">{shortDay(t.at).split(', ').at(-1)}{t.times > 1 && `, ${count(t.times, 'talk')}`}</span></span>{t.end === 'offer' ? <b>{ends(t)}</b> : t.end === 'open' && next ? <b>Next round {next}</b> : <span class="mute">{ends(t)}</span>}</p>
      {t.said && <p class="said">{t.said}</p>}
      {t.asked ? <details><summary>What they asked</summary><ul>{t.asked.split('\n').filter(l => l.trim()).map(l => <li>{l}</li>)}</ul></details>
        : adding ? <form onSubmit={(e) => { void run('they_asked', { job_id: t.job_id, asked: formData(e).asked }) }}><Area label={`What did ${t.company} ask?`} name="asked" required hint="One on each line. Say if one was hard." /><Problem>{problem}</Problem><div class="row"><button class="ink" disabled={busy}>Save</button><button type="button" class="plain" onClick={() => setAdding(false)}>Back</button></div></form>
          : fresh && <button class="link" onClick={() => setAdding(true)}>Add what they asked</button>}
    </li>
  )
}
const SHOWN = 5
const FRESH = 14
function Talks({ all, s }: { all: Talk[], s: State }) {
  const now = s.now, next = new Map([...s.meetings].reverse().map(m => [m.job_id, monthDay(m.starts)])), again = all.filter(t => t.end === 'open' && next.has(t.job_id)).length
  const first = all.length === SHOWN + 1 ? all.length : SHOWN, at = endsAt(all), fresh = (t: Talk) => daysSince(t.at, now) <= FRESH, n = (e: Talk['end']) => all.filter(t => t.end === e).length, parts = [n('offer') && `${n('offer')} made an offer`, n('no') && `${n('no')} said no${at.no > 1 && at.first > 0 && at.first < at.no ? ` (${at.first} after one talk, ${at.no - at.first} after more)` : ''}`, n('quiet') && `${n('quiet')} went quiet`, n('stopped') && `you stopped ${n('stopped')}`, again && `${again} booked you again`, n('open') > again && `${n('open') - again} haven't answered yet`].filter(Boolean)
  return (
    <section aria-labelledby="talks"><h2 id="talks">After you talk to them</h2>
      <p>{count(all.length, 'company', 'companies')}: {parts.join(', ')}. {all.some(t => t.asked === null && fresh(t)) && 'Add what they asked while you remember it. Your notes for the next interview are made from it.'}</p>
      <ul class="talks">{all.slice(0, first).map(t => <TalkRow key={t.job_id} t={t} fresh={fresh(t)} next={next.get(t.job_id)} />)}</ul>
      {all.length > first && <details><summary>The other {all.length - first}</summary><ul class="talks">{all.slice(first).map(t => <TalkRow key={t.job_id} t={t} fresh={fresh(t)} next={next.get(t.job_id)} />)}</ul></details>}
    </section>
  )
}

function NextOne({ i, s }: { i: Insights, s: State }) {
  const { where } = endsAt(i.talks), met = new Set(i.talks.map(t => t.job_id)), m = s.meetings.find(x => x.job_id !== null && met.has(x.job_id) === (where === 'later')), what = where === 'first' ? 'a first call' : 'a second interview'
  if (!m) return <Practice what={what} first="" />
  return <Practice what={`my ${m.title.split(',')[0]} interview`} first={<>Your next {where === 'first' ? 'first call' : 'one'} is <a href={`#/jobs/${m.job_id}`}>{m.title.split(',')[0]}</a>, {lower(dayWord(m.starts, s.now))}{m.not_confirmed ? ', ' : ' at '}{atTime(m)}.</>} />
}

function finding(i: Insights): [string, string | ComponentChildren | null, string | null, true?] {
  const calls = i.rates.groups.flatMap(g => g.rates.map(r => ({ ...r, by: g.by }))), all = i.rates.overall
  const best = calls.filter(r => r.call === 'better').sort((a, b) => b.low - a.low)[0], worst = calls.filter(r => r.call === 'worse').sort((a, b) => a.high - b.high)[0]
  const name = (r: typeof calls[number]) => (r.by === 'Title' ? (r.label === 'Other titles' ? 'Titles outside your list' : `${r.label} roles`) : r.by === 'Where you found it' ? `Jobs from ${/^linkedin/i.test(r.label) ? 'LinkedIn' : r.label.toLowerCase()}` : r.by === 'Pay' ? `Jobs where pay ${r.label.toLowerCase()}` : r.by.startsWith('How old') ? `Jobs ${r.label.toLowerCase()} you applied` : r.by.startsWith('Your agent') ? `Jobs your agent called ${r.label === 'A stretch' ? 'a stretch' : `a ${r.label.toLowerCase()}`}` : `${r.label} jobs`)
  const against = (r: typeof calls[number]) => `A person wrote back on ${r.hits} of ${r.n.toLocaleString()}, against ${(all.hits - r.hits).toLocaleString()} of ${(all.n - r.n).toLocaleString()} for everything else.`, young = i.sent > all.n ? ` The newest ${(i.sent - all.n).toLocaleString()} aren't counted until they're ${i.rates.window} days old.` : ''
  if (best) return [`${name(best)} are working best.`, `${against(best)} Send more of those.${young}`, best.by === 'Title' && best.label !== 'Other titles' ? best.label : null]
  if (worst) return [`${name(worst)} aren't working.`, `${against(worst)} Put the time somewhere else.${young}`, null]
  const over = i.talks.filter(t => t.end !== 'open'), at = endsAt(i.talks), told = `You've talked to ${i.talks.length} companies and ${at.no} said no`
  if (over.length >= 5 && over.length < USUAL.long && !over.some(t => t.end === 'offer')) return ['No offer yet, and that\'s common at this point.', <>{over.length} of your {i.talks.length} talks are finished. Employers talk to {USUAL.fewest} to {USUAL.most} people for each one they hire, <a href={USUAL.source} target="_blank" rel="noreferrer">about {USUAL.engineering} for engineers</a>. {at.where === 'first' ? `${at.first} of the ${at.no} noes came after one conversation, and about two in three people stop there. So the first call is still the one to practice.` : at.where === 'later' ? `${at.no - at.first} of the ${at.no} noes came after two conversations or more, so you get further than most. Those later rounds are the part to practice.` : ''}</>, null, at.where ? true : undefined]
  if (over.length >= 5 && !over.some(t => t.end === 'offer') && at.where === 'first') return ['When a talk ends in no, it\'s mostly the first one.', `${told}, ${at.first} of them after a single conversation. That first call is the part to practice.`, null, true]
  if (over.length >= 5 && !over.some(t => t.end === 'offer') && at.where === 'later') return ['You get past the first talk. It ends later on.', `${told}, ${at.no - at.first} of them after two conversations or more. Those later rounds are the part to practice.`, null, true]
  if (over.length >= 5 && !over.some(t => t.end === 'offer')) return ['The interviews are the part to work on.', `You've talked to ${i.talks.length} companies. ${over.length} are finished, and none made an offer. That's more than most people need. Being ready for what they ask may do more for you now than sending more.`, null]
  const lead = calls.filter(r => r.call === 'ahead').sort((a, b) => (a.more ?? 999) - (b.more ?? 999))[0]
  if (lead) return [`${name(lead)} are ahead, but it could be luck.`, `${against(lead)}${lead.more === null ? '' : ` If that holds, about ${lead.more} more would settle it.`}${young}`, lead.by === 'Title' && lead.label !== 'Other titles' ? lead.label : null]
  return [all.call === 'few' ? 'It\'s too early to say what\'s working.' : 'No title, source or pay band stands out yet.', null, null]
}

export function Working({ s }: { s: State }) {
  const { data: i, error } = useData<Insights>('/api/insights')
  if (!i) return <main><h1>Results</h1><Problem>{error}</Problem>{!error && <Loading />}</main>
  if (i.sent === 0) return <main><h1>Results</h1><p class="lede">This page fills in once applications go out. It needs about 20 that are at least two weeks old before it will compare anything.</p>{i.talks.length > 0 && <Talks all={i.talks} s={s} />}</main>
  const o = i.rates.overall, [found, why, title, practice] = finding(i), told = i.rates.groups.filter(g => !g.rates.every(r => r.call === 'few')), differs = told.some(g => g.rates.some(r => r.call !== 'same' && r.call !== 'few'))
  const names = told.map(g => ({ Title: 'title', 'Where you found it': 'site you found it on', Pay: 'pay', Remote: 'remote or not' } as Record<string, string>)[g.by] ?? (g.by.startsWith('How old') ? 'age of the posting' : 'fit your agent gave it'))
  const compare = <><p>Only applications at least {i.rates.window} days old count here, and only answers that came within those {i.rates.window} days, so new ones don't drag anything down. Overall it's {pct(o.rate)}, the upright line. Each bar is the range the true rate probably sits in.</p><div class="rate-grid">{told.map(g => <Rates g={g} base={o.rate} />)}</div></>
  return (
    <main class="working">
      <h1>{found}</h1>
      {why && <p class="lede">{why}</p>}
      {practice && <NextOne i={i} s={s} />}
      {title && <First title={title} titles={s.rules.titles} />}
      <p class={why ? 'sum' : 'lede'}>{count(i.sent, 'application')}. {i.heard.toLocaleString()} got any answer, {i.forward.toLocaleString()} got one from a person, {i.interviews.toLocaleString()} got an interview{i.met < i.interviews ? ` (${i.met.toLocaleString()} ${i.met === 1 ? 'has' : 'have'} happened)` : ''}{i.offers > 0 ? `, ${count(i.offers, 'offer')}` : ''}.</p>
      {i.talks.length > 0 && <Talks all={i.talks} s={s} />}
      <section aria-labelledby="curve"><h2 id="curve">When to stop waiting</h2>
        {i.curve.most !== null ? <><p>{i.curve.half === i.curve.most ? `Nearly all the answers you get, yes or no, come by day ${i.curve.most}.` : `Half of the answers you get, yes or no, come by day ${i.curve.half}, and nine in ten by day ${i.curve.most}.`} After that it counts as gone quiet here. Spend the energy elsewhere.</p><Curve curve={i.curve} /></>
          : <p>You have {count(i.curve.replies, 'reply', 'replies')} so far. At 10, this shows how long replies to you really take. Until then, {i.quiet_after} days counts as quiet.</p>}</section>
      <section aria-labelledby="rates"><h2 id="rates">What gets a person to write back</h2>
        {o.call === 'few' ? <p>{i.rates.old === 0 ? 'None of your applications are' : `Only ${count(i.rates.old, 'application is', 'applications are')}`} {i.rates.window} days old yet. Comparing groups before there are 20 would be guessing.</p>
          : told.length === 0 ? <p>There are too few of any one kind to compare yet.</p>
            : differs ? compare
              : <><p>Nothing you can pick makes a clear difference so far: not {names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]}. Of the {o.n.toLocaleString()} sent at least {i.rates.window} days ago, {o.hits} got a person, and the gaps between groups are small enough to be luck.</p><details><summary>See them compared</summary>{compare}</details></>}</section>
      <section aria-labelledby="flow"><h2 id="flow">Where they all went</h2><Flow flow={i.flow} /></section>
      <section aria-labelledby="weeks"><h2 id="weeks">Week by week</h2><Weeks weeks={i.weeks} /></section>
    </main>
  )
}
