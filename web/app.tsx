import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Answers } from './answers.tsx'
import { Calendar } from './calendar.tsx'
import { Jobs } from './jobs.tsx'
import { listen, sentTo, signInAt, type State, useData, useLand, useZone } from './lib.ts'
import { Setup } from './setup.tsx'
import { wishing } from './wish.tsx'
import { Sent } from './sent.tsx'
import { Today, yoursNow } from './today.tsx'
import { Working } from './working.tsx'
import { WorkLog } from './log.tsx'

const PAGES: [string, string, string?][] = [['', 'Today'], ['jobs', 'Jobs'], ['calendar', 'Calendar'], ['working', 'Results'], ['answers', 'Answers'], ['setup', 'Setup']]

const getIt = document.querySelector<HTMLMetaElement>('meta[name="get-it"]')?.content

function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => { const h = () => { setHash(location.hash) }; addEventListener('hashchange', h); return () => removeEventListener('hashchange', h) }, [])
  const { data: s, error } = useData<State>('/api/state')
  const [path, q] = hash.replace(/^#\/?/, '').split('?') as [string, string | undefined], [page, sub] = path.split('/') as [string, string | undefined], name = page === 'log' ? 'Work search log' : PAGES.find(p => p[0] === page)?.[1]
  useEffect(() => { document.title = `${name ?? 'Not found'}, Job hunt`; if (!sub) scrollTo(0, 0) }, [page])
  const first = useRef<string | null>(null)
  useEffect(() => {
    if (!s) return
    if (first.current === null) first.current = s.version
    else if (s.version !== first.current && !document.activeElement?.matches('input, textarea, select')) location.reload()
  }, [s])
  if (s) { useZone(s.rules.time_zone); useLand(s.rules) }
  const needs = s ? yoursNow(s) : 0
  return (
    <>
      <header class="sign"><nav aria-label="Pages">{s && page === '' && wishing(s) === 'asks' ? <span class="alone">Job hunt</span> : PAGES.map(([p, n, small]) => <a href={`#/${p}`} aria-current={p === page ? 'page' : undefined}>{small ? <><span class="long">{n}</span><span class="tiny-name">{small}</span></> : n}{p === '' && needs > 0 && !(s && page === '' && sentTo(s, hash)) && <span class="badge" aria-label={`${needs} for you`}>{needs}</span>}</a>)}</nav>
        {s?.demo && <p class="strip">{getIt ? <>This is a pretend job search for someone called Maya. Press anything. Nothing is really sent. <a href={getIt}>Get it for yours</a></> : 'This is a made-up hunt, so press anything. Nothing here is kept.'}</p>}</header>
      {error && <p class="strip bad" role="alert">{error}{signInAt() !== null && <> <a href={signInAt()!} target="_blank" rel="noopener">Sign in</a></>}</p>}
      {s && (page === '' && sentTo(s, hash) ? <Sent key={hash} s={s} ids={sentTo(s, hash)!} /> : page === '' ? <Today s={s} /> : page === 'jobs' ? <Jobs s={s} query={new URLSearchParams(q)} open={sub ? Number(sub) : null} /> : page === 'calendar' ? <Calendar s={s} /> : page === 'working' ? <Working s={s} /> : page === 'answers' ? <Answers /> : page === 'setup' ? <Setup s={s} part={sub ?? null} /> : page === 'log' ? <WorkLog s={s} from={sub ?? null} /> : <main><h1>There's nothing here</h1><p><a href="#/">Go to Today</a></p></main>)}
    </>
  )
}
listen()
render(<App />, document.getElementById('app')!)
