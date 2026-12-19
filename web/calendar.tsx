import { useState } from 'preact/hooks'
import { addDays, DAY_KEYS, hoursOn, localTime, sideBySide, type Span, stretches, wallToUtc, weekday } from '../src/time.ts'
import { atTime, type Busy, clock, dateKey, type Hold, type Meeting, monthDay, type State, useAct, useData } from './lib.ts'
import { anyTime, type Kept, KeptFree, MeetingSheet, NewMeeting } from './meeting.tsx'
import { Loading, Problem } from './ui.tsx'

type Cal = { meetings: Meeting[], holds: Kept[], busy: Busy[] }
const hours = (hm: string) => Number(hm.slice(0, 2)) + Number(hm.slice(3)) / 60
const short = (x: { starts: string, ends: string }) => { const n = (Date.parse(x.ends) - Date.parse(x.starts)) / 60_000; return n < 28 ? ' tiny sliver' : n < 40 ? ' tiny' : n < 60 ? ' short' : n < 80 ? ' hour' : '' }
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function Calendar({ s }: { s: State }) {
  const r = s.rules, zone = r.time_zone, today = dateKey(s.now), [week, setWeek] = useState(today), [open, setOpen] = useState<number | null>(null), [adding, setAdding] = useState(false), [held, setHeld] = useState<Kept[] | null>(null), { run, busy, problem } = useAct()
  const from = wallToUtc(week, '00:00', zone), to = wallToUtc(addDays(week, 7), '00:00', zone)
  const { data, error } = useData<Cal>(`/api/calendar?from=${from.toISOString()}&to=${to.toISOString()}`)
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i))
  const all = data ? [...data.meetings, ...data.holds, ...data.busy.filter(b => !b.all_day)] : []
  const local = all.filter(x => Date.parse(x.ends) > from.getTime() && Date.parse(x.starts) < to.getTime())
  const usual = DAY_KEYS.flatMap(k => stretches(r.hours[k]))
  const first = Math.floor(Math.max(0, Math.min(...usual.map(h => hours(h.from) - 1), ...local.map(x => hours(localTime(new Date(x.starts), zone)))))), last = Math.ceil(Math.min(24, Math.max(...usual.map(h => hours(h.until) + 1), ...local.map(x => { const e = hours(localTime(new Date(x.ends), zone)); return e <= hours(localTime(new Date(x.starts), zone)) ? 24 : e }))))
  const dues = (d: string) => s.tasks.filter(t => t.due !== null && dateKey(t.due) === d)
  const PX = last - first > 11 ? 60 : 72, top = (h: number) => (h - first) * PX
  const on = (x: { starts: string, ends: string }, d: string) => dateKey(x.starts) <= d && dateKey(new Date(Date.parse(x.ends) - 1)) >= d
  const weekend = days.some(d => [0, 6].includes(weekday(d)) && (d === today || r.hours[DAY_KEYS[weekday(d)]!] !== null || local.some(x => on(x, d)) || dues(d).length > 0)), shown = days.filter(d => weekend || ![0, 6].includes(weekday(d)))
  const beside = new Map(shown.flatMap(d => [...sideBySide(local.filter(x => on(x, d)))].map(([x, v]) => [`${d} ${x.starts} ${x.ends} ${'title' in x ? x.title : x.person}`, v] as const)))
  const offered = new Map<string, Kept[]>()
  for (const o of s.offers) if (shown.some(d => on(o, d))) { const who = o.company ?? o.person; offered.set(who, [...offered.get(who) ?? [], o]) }
  const place = (x: Span & ({ title: string } | { person: string }), d: string) => {
    const { at, of } = beside.get(`${d} ${x.starts} ${x.ends} ${'title' in x ? x.title : x.person}`) ?? { at: 0, of: 1 }
    const a = dateKey(x.starts) < d ? 0 : hours(localTime(new Date(x.starts), zone)), b = dateKey(new Date(Date.parse(x.ends) - 1)) > d ? 24 : hours(localTime(new Date(x.ends), zone)) || 24
    return { top: `${top(Math.max(a, first))}px`, height: `${Math.max(24, (Math.min(b, last) - Math.max(a, first)) * PX - 2)}px`, ...(of > 1 ? { left: `calc(${at * 100 / of}% + 2px)`, right: `calc(${(of - 1 - at) * 100 / of}% + 2px)` } : {}) }
  }
  return (
    <main class="cal">
      <div class="head"><h1>{monthDay(wallToUtc(shown[0]!, '12:00', zone))} to {shown[0]!.slice(0, 7) === shown.at(-1)!.slice(0, 7) ? Number(shown.at(-1)!.slice(8)) : monthDay(wallToUtc(shown.at(-1)!, '12:00', zone))}</h1><div class="row"><button aria-label="The 7 days before" onClick={() => setWeek(addDays(week, -7))}>Back</button><button aria-label="The 7 days after" onClick={() => setWeek(addDays(week, 7))}>Next</button>{week !== today && <button onClick={() => setWeek(today)}>Today</button>}<button class="ink" onClick={() => setAdding(true)} ><span>Book<span class="roomy"> a meeting</span></span></button></div></div>
      <p class="key"><span class="k-meet">Interviews and calls</span><span class="k-hold">Kept free until someone picks</span><span class="k-busy">On your calendar</span><span class="k-off">Outside your interview hours</span></p>
      {offered.size > 0 && <p class="also">Also offered, so these hours may fill: {[...offered].flatMap(([who, l]) => anyTime(l, s.now).map(([of, words]) => ({ who, of, words }))).map((o, i) => <>{i > 0 && '; '}<button class="link" onClick={() => setHeld(o.of)}>{o.who}</button>, {o.words}</>)}.</p>}
      <Problem>{error ?? problem}</Problem>
      {!data ? <Loading /> : <>
        <div class="week" style={{ '--days': shown.length, '--tall': `${top(last)}px` }}>
          <div class="hours" aria-hidden="true">{Array.from({ length: last - first }, (_, i) => first + i).map(h => <span style={{ top: `${top(h)}px` }}>{new Intl.DateTimeFormat(undefined, { hour: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 1, h)))}</span>)}</div>
          {shown.map(d => (
            <section class={`day${d === today ? ' now' : ''}${d < today && !all.some(x => on(x, d)) && dues(d).length === 0 ? ' gone' : ''}`} aria-label={monthDay(wallToUtc(d, '12:00', zone))}>
              <h2>{NAMES[weekday(d)]} <b>{Number(d.slice(8))}</b>{r.hours[DAY_KEYS[weekday(d)]!] && d >= today && <button class="link off-toggle" disabled={busy} aria-pressed={r.days_off.includes(d)} onClick={() => { void run('rules', { days_off: r.days_off.includes(d) ? r.days_off.filter(x => x !== d) : [...r.days_off, d].sort() }) }}>{r.days_off.includes(d) ? 'Off. Undo' : 'Take off'}</button>}</h2>
              <div class="tops">{dues(d).map(t => <a class="due" href={`#/jobs/${t.job.id}`} title={t.what}><b>{t.job.company}</b> due {clock(t.due!)}</a>)}{data.busy.filter(b => b.all_day && on(b, d)).map(b => <p class="allday">{b.title}</p>)}</div>
              <div class="lane" style={{ backgroundSize: `100% ${PX}px` }}>
                {(() => { const open = stretches(hoursOn(r, d)); return [...open, null].map((h, i) => { const at = i === 0 ? 0 : top(hours(open[i - 1]!.until)); return <i class="off" style={{ top: `${at}px`, ...(h ? { height: `${top(hours(h.from)) - at}px` } : { bottom: 0 }) }} /> }) })()}
                {d === today && (() => { const n = hours(localTime(new Date(s.now), zone)); return n > first && n < last ? <i class="line-now" style={{ top: `${top(n)}px` }} /> : null })()}
                {[
                  ...data.busy.filter(b => !b.all_day && on(b, d)).map(b => ({ at: b.starts, el: <div class={`box busy${short(b)}`} title={b.title} style={place(b, d)}><b>{b.title}</b><span>{clock(b.starts)}</span></div> })),
                  ...data.holds.filter(h => on(h, d)).map(h => ({ at: h.starts, el: <button class={`box hold${short(h)}`} style={place(h, d)} onClick={() => setHeld([h])}><b>{[h.company, h.person].filter(Boolean).join(', ')}</b><span>{clock(h.starts)}<span class="says">, kept free</span></span></button> })),
                  ...data.meetings.filter(m => on(m, d)).map(m => ({ at: m.starts, el: <button class={`box meet${short(m)}${m.state !== 'booked' ? ' past' : m.not_confirmed ? ' maybe' : ''}`} title={`${m.title}, ${atTime(m)}`} style={place(m, d)} onClick={() => setOpen(m.id)}><b>{m.title}</b><span>{atTime(m)}</span></button> })),
                ].sort((a, b) => a.at.localeCompare(b.at)).map(x => x.el)}
                {data.busy.length + data.holds.length + data.meetings.length > 0 && !all.some(x => on(x, d)) && dues(d).length === 0 && <span class="nothing">Nothing on</span>}
              </div>
            </section>))}
        </div>
        {s.calendar.kind === 'none' && s.calendar.read_only.length === 0 && !s.demo && <p class="nudge">This only shows what's booked here. <a href="#/setup/calendar">Connect your calendar</a> to see the rest of your week and keep both in step.</p>}
      </>}
      {open !== null && data && <MeetingSheet id={open} meetings={data.meetings} asked={s.asked} now={s.now} loose={s.calendar.kind === 'none'} onClose={() => setOpen(null)} />}
      {held && <KeptFree of={held} onClose={() => setHeld(null)} />}
      {adding && <NewMeeting onClose={() => setAdding(false)} />}
    </main>
  )
}
