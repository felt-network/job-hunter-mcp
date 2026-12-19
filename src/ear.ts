import type { Hunt } from './hunt.ts'

const TOLD = 'agent_told', DAY = 86_400_000
export const UNDO_MS = 6000

export class Ear {
  private readonly hunt: Hunt
  private readonly calls = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | null = null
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
      ...h.answeredSince(new Date(h.now().getTime() - DAY).toISOString()).filter(a => a.kind !== 'apply' && (a.kind !== 'reply' || h.repliesToSend().some(r => r.id === a.id))).map(a => `answer ${a.id} ${a.answered_at}`),
      ...(w => (w && !w.read ? [`wish ${w.at}`] : []))(h.wish()), ...h.approvedNotSent().map(j => `apply ${j.id}`), ...h.toNudge().map(n => `nudge ${n.job.id}`), ...h.addedByPerson().map(j => `added ${j.id}`),
    ]
  }
  private tell(): void {
    if (!this.listening) return
    const now = this.waiting(), told = new Set(JSON.parse(this.hunt.setting(TOLD) ?? '[]') as string[]), fresh = now.some(w => !told.has(w))
    if (fresh || told.size !== now.length) this.hunt.set(TOLD, JSON.stringify(now))
    if (fresh) for (const call of this.calls) call()
  }
}
