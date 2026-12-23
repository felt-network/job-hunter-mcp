import { useState } from 'preact/hooks'
import { count, showing, type State } from './lib.ts'
import { atLength } from '../src/text.ts'
import { Answered, AskCard, type Done } from './ask.tsx'

const AT_ONCE = 5
const toWrite = (a: State['asks'][number] | undefined): boolean => a !== undefined && a.choices === null && atLength(a.question)
export function Sent({ s, ids: all }: { s: State, ids: number[] }) {
  const [done, setDone] = useState<Done[]>([]), here = all.filter(id => s.asks.some(a => a.id === id) || done.some(d => d.id === id)).sort((x, y) => Number(toWrite(s.asks.find(a => a.id === x))) - Number(toWrite(s.asks.find(a => a.id === y)))), { shown: ids, waiting: rest } = showing(here, done.map(d => d.id), AT_ONCE), settled = all.length - here.length, answered = (d: Done) => setDone([...done.filter(x => x.id !== d.id), d])
  const open = ids.filter(id => s.asks.some(a => a.id === id) && !done.some(d => d.id === id)).length, hi = s.rules.name ? `${s.rules.name}, ` : ''
  const say = open > 0 ? `${hi}${open === 1 ? `one ${done.length ? 'more ' : ''}question` : count(open, `${done.length ? 'more ' : ''}question`)} from your agent.` : done.length > 0 ? 'That\'s all of them. Thank you.' : `${all.length === 1 ? 'This question isn\'t' : 'These questions aren\'t'} waiting for you any more.`
  const cards = ids.map((id) => {
    const a = s.asks.find(x => x.id === id), d = done.find(x => x.id === id)
    if (d) return <Answered key={`d${id}`} d={d} onUndo={() => setDone(done.filter(x => x.id !== id))} />
    if (!a) return null
    return toWrite(a) ? <AskCard key={`a${id}`} a={a} now={s.now} onDone={answered} /> : <li class="ask quicks" key={`a${id}`}><ul><AskCard a={a} now={s.now} quick onDone={answered} /></ul></li>
  }).filter(Boolean)
  return (
    <main class="today sent">
      <h1>{say[0]!.toUpperCase() + say.slice(1)}</h1>
      {cards.length > 0 && <div class="asks"><ul>{cards}</ul></div>}
      {here.length > 0 && settled > 0 && <p class="mute">{settled === 1 ? 'One more you were sent isn\'t' : `${settled} more you were sent aren\'t`} waiting any more.</p>}
      {rest > 0 && <p class="mute">{rest === 1 ? 'One more is' : `${rest} more are`} waiting, with everything else for today.</p>}
      <p><a class={open ? '' : 'button ink'} href="#/">See everything for today</a></p>
    </main>
  )
}
