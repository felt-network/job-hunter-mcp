import { useEffect, useRef, useState } from 'preact/hooks'
import { type Insights, monthDay } from './lib.ts'

function useWidth(): [{ current: HTMLDivElement | null }, number] {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useEffect(() => { const o = new ResizeObserver(e => setW(Math.floor(e[0]!.contentRect.width))); o.observe(ref.current!); return () => o.disconnect() }, [])
  return [ref, w]
}
const pct = (x: number) => `${(x * 100).toFixed(x > 0 && x < 0.1 ? 1 : 0)}%`
const Table = ({ head, rows }: { head: string[], rows: (string | number)[][] }) => <details class="as-table"><summary>As a table</summary><table><thead><tr>{head.map(h => <th scope="col">{h}</th>)}</tr></thead><tbody>{rows.map(r => <tr>{r.map((c, i) => (i === 0 ? <th scope="row">{c}</th> : <td>{c}</td>))}</tr>)}</tbody></table></details>

export function Flow({ flow }: { flow: Insights['flow'] }) {
  const [ref, w] = useWidth(), narrow = w < 560, order = ['sent', 'talking', 'interview', 'offer', 'accepted', 'open', 'waiting', 'no', 'stopped', 'quiet']
  const SHORT: Record<string, string> = { talking: 'Wrote back', interview: 'Interview', offer: 'Offer' }
  const node = new Map(flow.nodes.map(n => [n.id, n])), total = node.get('sent')?.n ?? 0, rank = (id: string) => order.indexOf(id)
  const cols = [...new Set(flow.nodes.map(n => n.col))].sort(), H = 320, gap = 26, bar = 10, head = 54
  const ends = flow.nodes.filter(n => n.col === 4).sort((a, b) => rank(a.id) - rank(b.id)), least = 3
  const scale = (H - gap * Math.max(ends.length - 1, 1)) / total, tall = (n: number) => Math.max(least, n * scale)
  const label = narrow ? 92 : 168, x = (c: number) => (cols.length === 1 ? 0 : c === 4 ? w - label - bar : (cols.indexOf(c) / (cols.length - 1)) * (w - label - bar))
  const y = new Map<string, number>()
  let at = head
  for (const n of ends) { y.set(n.id, at); at += tall(n.n) + gap }
  for (const n of flow.nodes) if (n.col < 4) y.set(n.id, head)
  const stack = (side: 'from' | 'to', sort: (a: typeof flow.links[number], b: typeof flow.links[number]) => number) => {
    const used = new Map<string, number>(), top = new Map<typeof flow.links[number], number>()
    for (const l of [...flow.links].sort(sort)) { const id = l[side]; top.set(l, y.get(id)! + (used.get(id) ?? 0)); used.set(id, (used.get(id) ?? 0) + l.n * scale) }
    return top
  }
  const leaves = stack('from', (a, b) => rank(a.to) - rank(b.to)), lands = stack('to', (a, b) => rank(b.from) - rank(a.from))
  const says = (l: typeof flow.links[number]) => `${node.get(l.from)!.label} to ${node.get(l.to)!.label}: ${l.n}`
  return (
    <div ref={ref} class="chart">
      {w > 0 && <svg width={w} height={Math.max(H + head, at - gap) + 14} role="img" aria-label={flow.links.map(says).join('. ')}>
        {[...flow.links].sort((a, b) => rank(a.from) - rank(b.from) || rank(b.to) - rank(a.to)).map((l) => {
          const t = tall(l.n), y0 = leaves.get(l)!, y1 = lands.get(l)!, x0 = x(node.get(l.from)!.col) + bar, x1 = x(node.get(l.to)!.col), m = (x0 + x1) / 2
          return <path class={`flow f-${l.to}`} d={`M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}V${y1 + t}C${m} ${y1 + t} ${m} ${y0 + t} ${x0} ${y0 + t}Z`}><title>{says(l)}</title></path>
        })}
        {flow.nodes.map((n) => {
          const nx = x(n.col), ny = y.get(n.id)!, h = tall(n.n), end = n.col === 4
          return <g><rect class={`node f-${n.id}`} x={nx} y={ny} width={bar} height={h} />{end
            ? <text x={nx + bar + 8} y={ny + h / 2 + 5} class="lab"><tspan class="num">{n.n.toLocaleString()}</tspan>{narrow ? <tspan x={nx + bar + 8} dy="15">{n.label}</tspan> : <tspan dx="6">{n.label}</tspan>}</text>
            : <text x={nx} y={head - 32} class="lab"><tspan class="num big">{n.n.toLocaleString()}</tspan><tspan x={nx} dy="20" class={narrow ? 'small' : ''}>{narrow ? SHORT[n.id] ?? n.label : n.label}</tspan></text>}</g>
        })}
      </svg>}
      <Table head={['From', 'To', 'How many']} rows={flow.links.map(l => [node.get(l.from)!.label, node.get(l.to)!.label, l.n])} />
    </div>
  )
}

export function Curve({ curve }: { curve: Insights['curve'] }) {
  const [ref, w] = useWidth(), H = 220, left = 8, bottom = 28, right = 14, last = Math.max(curve.points.at(-1)!.day, (curve.most ?? 0) * 1.3, 14), top = curve.reach * 1.12
  const X = (d: number) => left + (d / last) * (w - left - right), Y = (s: number) => 12 + (1 - s / top) * (H - 12 - bottom)
  const share = (d: number) => curve.points.filter(p => p.day <= d).at(-1)!.share
  let path = `M${X(0)} ${Y(0)}`
  for (const p of curve.points.slice(1)) path += `H${X(p.day)}V${Y(p.share)}`
  path += `H${X(last)}`
  const mark = (d: number, words: string, anchor: 'start' | 'end') => <g><line x1={X(d)} x2={X(d)} y1={Y(share(d))} y2={H - bottom} class="drop" /><circle cx={X(d)} cy={Y(share(d))} r="5" class="dot" /><text x={X(d) + (anchor === 'start' ? 9 : -9)} y={Y(share(d)) + (anchor === 'start' ? 20 : -10)} text-anchor={anchor} class="lab"><tspan class="num">Day {d}</tspan> {words}</text></g>
  const step = last > 45 ? 14 : last > 20 ? 7 : 2
  return (
    <div ref={ref} class="chart">
      {w > 0 && <svg width={w} height={H} role="img" aria-label={`Half of replies come by day ${curve.half}, nine in ten by day ${curve.most}.`}>
        <path d={`${path}V${H - bottom}H${X(0)}Z`} class="area" /><path d={path} class="line" /><line x1={left} x2={w - right} y1={H - bottom} y2={H - bottom} class="axis" />
        {Array.from({ length: Math.floor(last / step) + 1 }, (_, i) => i * step).map(d => <text x={X(d)} y={H - 8} class="tick" text-anchor={d === 0 ? 'start' : X(d) > w - 20 ? 'end' : 'middle'}>{d === 0 ? 'Sent' : d}</text>)}
        {curve.half !== null && mark(curve.half, 'half are in', 'start')}{curve.most !== null && curve.most !== curve.half && mark(curve.most, '9 in 10 are in', 'end')}
      </svg>}
      <Table head={['By day', 'Share that hear back by then, judged from the ones that old']} rows={curve.points.slice(1).map(p => [p.day, pct(p.share)])} />
    </div>
  )
}

const CALL: Record<string, string> = { better: 'Works better', worse: 'Works worse', ahead: 'Ahead, could be luck', behind: 'Behind, could be luck', same: 'No clear difference', few: 'Too few to tell' }
type Group = Insights['rates']['groups'][number]
function Rows({ rates, base, top }: { rates: Group['rates'], base: number, top: number }) {
  const X = (v: number) => `${Math.min(100, (v / top) * 100)}%`
  return (
    <ul>{rates.map(r => (
      <li class={`c-${r.call}`}>
        <span class="name">{r.label}</span><span class="frac"><b>{pct(r.rate)}</b> {r.hits} of {r.n.toLocaleString()}</span>
        <span class="range" aria-hidden="true"><u style={{ left: X(base) }} />{r.call !== 'few' && <i style={{ left: X(r.low), width: `calc(${X(r.high)} - ${X(r.low)})` }} />}<b style={{ left: X(r.rate) }} /></span>
        <span class="call">{CALL[r.call]}</span>
      </li>))}</ul>
  )
}
export function Rates({ g, base }: { g: Group, base: number }) {
  const says = g.rates.filter(r => r.call !== 'same' && r.call !== 'few'), rest = g.rates.filter(r => !says.includes(r)), few = rest.every(r => r.call === 'few')
  const top = Math.min(1, Math.max(0.05, base * 1.5, ...g.rates.filter(r => r.call !== 'few').map(r => r.high)) * 1.05)
  return (
    <div class="rates">
      <h3>{g.by}</h3>
      {says.length > 0 ? <Rows rates={says} base={base} top={top} /> : <p>{few ? 'Too few of each to compare yet.' : 'No clear difference.'}</p>}
      {rest.length > 0 && <details><summary>{says.length === 0 ? `All ${rest.length}` : `The other ${rest.length}, ${few ? 'too few to tell' : 'no clear difference'}`}</summary><Rows rates={rest} base={base} top={top} /></details>}
    </div>
  )
}

export function Weeks({ weeks }: { weeks: Insights['weeks'] }) {
  const top = Math.max(1, ...weeks.map(w => w.sent)), say = Math.max(1, Math.ceil(weeks.length / 6))
  return (
    <div class="chart">
      <ol class="weeks" aria-hidden="true">{weeks.map((w, i) => <li title={`Week of ${monthDay(`${w.week}T18:00:00Z`)}: ${w.sent} sent, ${w.heard} replies, ${w.meetings} meetings`}><span class="n">{w.sent || ''}</span><span class="col" style={{ height: `${(w.sent / top) * 130}px` }} /><span class="dots">{w.meetings > 0 && <b>{w.meetings}</b>}</span><span class="wk">{(weeks.length - 1 - i) % say === 0 ? monthDay(`${w.week}T18:00:00Z`) : ''}</span></li>)}</ol>
      <p class="key"><span class="k-sent">Applications sent</span><span class="k-meet">Interviews and calls</span></p>
      <Table head={['Week of', 'Sent', 'Replies', 'A person wrote back', 'Meetings']} rows={weeks.map(w => [monthDay(`${w.week}T18:00:00Z`), w.sent, w.heard, w.forward, w.meetings])} />
    </div>
  )
}
