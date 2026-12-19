import type { Hunt } from './hunt.ts'

type Seen = { first: string, at: string, n: number }
const READ = 'agent_read_at', DAY = 86_400_000, MOST_MS = 30 * 60_000, TRIES = 3
export const UNDO_MS = 6000, AGAIN_MS = 60_000, LATE_MS = 15 * 60_000, GIVEN_UP_MS = 45 * 60_000
const goesOut = (what: string): boolean => what.startsWith('reply ') || what.startsWith('apply ')

export class Ear {
  private readonly hunt: Hunt
  private readonly calls = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private repeat: ReturnType<typeof setTimeout> | null = null
  constructor(hunt: Hunt) { this.hunt = hunt }

  get listening(): boolean { return this.calls.size > 0 }
  listen(call: () => void): () => void {
    this.calls.add(call); this.soon(0)
    return () => { this.calls.delete(call) }
  }
  soon(wait = UNDO_MS): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.timer = null; this.tell() }, wait)
    this.timer.unref()
  }
  private waiting(): string[] {
    const h = this.hunt
    return [
      ...h.answeredSince(new Date(h.now().getTime() - DAY).toISOString()).filter(a => a.kind !== 'apply' && (a.kind !== 'reply' || h.repliesToSend().some(r => r.id === a.id))).map(a => `${a.kind === 'reply' ? 'reply' : 'answer'} ${a.id} ${a.answered_at}`),
      ...(w => (w && !w.read ? [`wish ${w.at}`] : []))(h.wish()), ...h.approvedNotSent().map(j => `apply ${j.id}`), ...h.toNudge().map(n => `nudge ${n.job.id}`), ...h.addedByPerson().map(j => `added ${j.id}`),
    ]
  }
  private seen(): Record<string, Seen> { return JSON.parse(this.hunt.setting(READ) ?? '{}') as Record<string, Seen> }
  private keep(seen: Record<string, Seen>): void { const s = JSON.stringify(seen); if (s !== (this.hunt.setting(READ) ?? '{}')) this.hunt.set(READ, s) }
  private since(at: string): number { return this.hunt.now().getTime() - Date.parse(at) }
  private lateIn(what: string, s: Seen): number | null { return goesOut(what) && s.n < TRIES ? LATE_MS * 2 ** (s.n - 1) - this.since(s.at) : null }
  private open(): { unread: boolean, next: number | null } {
    const now = this.waiting(), seen = Object.fromEntries(Object.entries(this.seen()).filter(([w]) => now.includes(w)))
    this.keep(seen)
    const late = now.map(w => (seen[w] ? this.lateIn(w, seen[w]) : 0)).filter(n => n !== null)
    return { unread: late.some(n => n <= 0), next: late.length ? Math.min(...late) : null }
  }
  private tell(again = AGAIN_MS): void {
    if (this.repeat) { clearTimeout(this.repeat); this.repeat = null }
    if (!this.listening) return
    const { unread, next } = this.open()
    if (next === null) return
    if (unread) for (const call of this.calls) call()
    this.repeat = setTimeout(() => { this.tell(unread ? Math.min(again * 2, MOST_MS) : AGAIN_MS) }, unread ? again : next + 1000)
    this.repeat.unref()
  }
  wasRead(): void {
    const at = this.hunt.now().toISOString(), seen = this.seen()
    this.keep(Object.fromEntries(this.waiting().map((w) => { const s = seen[w], late = s && this.lateIn(w, s); return [w, !s ? { first: at, at, n: 1 } : typeof late === 'number' && late <= 0 ? { ...s, at, n: s.n + 1 } : s] })))
    this.tell()
  }
  private heldFor(kind: 'reply' | 'apply', id: number): number | null { const s = Object.entries(this.seen()).find(([w]) => w.split(' ')[0] === kind && w.split(' ')[1] === String(id)); return s ? this.since(s[1].first) : null }
  mayHaveGone(kind: 'reply' | 'apply', id: number): boolean { const ms = this.heldFor(kind, id); return ms !== null && ms >= LATE_MS }
  hasIt(kind: 'reply' | 'apply', id: number): boolean { const ms = this.heldFor(kind, id); return ms !== null && ms < GIVEN_UP_MS }
}
