import { useEffect, useRef, useState } from 'preact/hooks'
import { count, floorText, type Rules, since, type State, useAct } from './lib.ts'
import { Area, formData, Problem } from './ui.tsx'

const WAITS = 20 * 60_000
export const wishing = (s: State): 'asks' | 'looks' | null => {
  if (!s.listening || s.counts.open > 0 || s.asks.length > 0) return null
  if (s.wish === null) return s.rules.titles.length === 0 && Object.values(s.counts).every(n => n === 0) ? 'asks' : null
  return Date.parse(s.now) - Date.parse(s.wish.at) < WAITS ? 'looks' : null
}

const several = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs.at(-1)}`)
const sought = (r: Rules): string => `${(r.titles[0] ?? '').toLowerCase()} jobs${r.places.length > 0 ? ` near ${several(r.places.slice(0, 2))}` : ''}${floorText(r) ? `, ${floorText(r)} and up` : ''}`

function Words({ s, was, onSaid }: { s: State, was?: string, onSaid?: () => void }) {
  const { run, busy, problem } = useAct()
  return (
    <section class="wish"><h1>{s.rules.name ? `${s.rules.name}, what` : 'What'} work do you want?</h1>
      <form onSubmit={(e) => { e.preventDefault(); void run('wish', { text: formData(e).text }).then((r) => { if (r) onSaid?.() }) }}>
        <Area label="What you did last, and what you want next" name="text" rows={5} required defaultValue={was ?? ''} hint="Say it like you'd tell a friend. Where you live and the least you'd take help the most." />
        <button class="ink" disabled={busy}>Start looking</button>
      </form>
      <Problem>{problem}</Problem>
      <p class="fine">Like this: I ran the office at a dental practice in Pueblo for 9 years. I want the same again, not downtown, $55K or more.</p></section>
  )
}

const WHY: [string, (r: Rules) => string][] = [['title', () => 'other work'], ['place', () => 'too far away'], ['pay', r => `under ${floorText(r) ?? 'your pay'}`]]
function Looks({ s }: { s: State }) {
  const [again, setAgain] = useState(false), w = s.wish!, l = s.looking && s.looking.at >= w.at ? s.looking : null, said = s.just_said && s.just_said.at > (l?.at ?? w.at) ? s.just_said : null, d = l?.done ?? null, head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { scrollTo(0, 0); head.current?.focus() }, [again])
  if (again) return <Words s={s} was={w.text} onSaid={() => setAgain(false)} />
  const known = WHY.map(([k, say]) => [d?.left_out[k] ?? 0, say(s.rules)] as const).filter(([n]) => n > 0), rest = d ? Object.values(d.left_out).reduce((a, b) => a + b, 0) - known.reduce((a, [n]) => a + n, 0) : 0
  const gone = [...known, ...(rest > 0 ? [[rest, 'for other reasons'] as const] : [])].map(([n, why]) => `${n.toLocaleString('en-US')} ${why}`).join(', ')
  return (
    <section class="wish" aria-live="polite"><h1 ref={head} tabIndex={-1}>{w.read ? `Looking for ${sought(s.rules)}.` : 'Reading what you wrote.'}</h1>
      <p><button class="link" onClick={() => setAgain(true)}>{w.read ? 'Not right? Say it again' : 'Change it'}</button></p>
      <ul class="steps">
        <li class={w.read ? 'ticked' : 'now'}>{w.read ? 'Read what you wrote' : `Started ${since(w.at, s.now) === 'just now' ? 'just now' : `${since(w.at, s.now)} ago`}`}</li>
        {w.read && (d ? <li class="ticked">Looked through {count(d.open, 'open job')}</li> : <li class="now">{l ? 'Going through employers\' job lists' : 'Finding employers near you'}</li>)}
        {d && gone && <li class="ticked">Left out {gone}</li>}
        {said && <><li class="ticked">{said.question} <b>{said.answer}</b></li><li class="now">Looking again with that in mind</li></>}
        {d && !said && <li class="now">{d.left > 0 ? `Reading the ${d.left === 1 ? 'one' : d.left.toLocaleString('en-US')} that could fit` : 'None of those fit. Working out where to look next'}</li>}
      </ul></section>
  )
}
export const Wish = ({ s }: { s: State }) => (wishing(s) === 'asks' ? <Words s={s} /> : <Looks s={s} />)
