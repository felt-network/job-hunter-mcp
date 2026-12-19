import type { Hunt } from './hunt.ts'

const READ = 'agent_read', DAY = 86_400_000, MOST_MS = 30 * 60_000
export const UNDO_MS = 6000, AGAIN_MS = 60_000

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
      ...h.answeredSince(new Date(h.now().getTime() - DAY).toISOString()).filter(a => a.kind !== 'apply' && (a.kind !== 'reply' || h.repliesToSend().some(r => r.id === a.id))).map(a => `answer ${a.id} ${a.answered_at}`),
      ...(w => (w && !w.read ? [`wish ${w.at}`] : []))(h.wish()), ...h.approvedNotSent().map(j => `apply ${j.id}`), ...h.toNudge().map(n => `nudge ${n.job.id}`), ...h.addedByPerson().map(j => `added ${j.id}`),
    ]
  }
  private keep(read: string[]): void { const s = JSON.stringify(read); if (s !== (this.hunt.setting(READ) ?? '[]')) this.hunt.set(READ, s) }
  private unread(): boolean {
    const now = this.waiting(), read = (JSON.parse(this.hunt.setting(READ) ?? '[]') as string[]).filter(r => now.includes(r))
    this.keep(read)
    return now.some(w => !read.includes(w))
  }
  private tell(again = AGAIN_MS): void {
    if (this.repeat) { clearTimeout(this.repeat); this.repeat = null }
    if (!this.listening || !this.unread()) return
    for (const call of this.calls) call()
    this.repeat = setTimeout(() => { this.tell(Math.min(again * 2, MOST_MS)) }, again)
    this.repeat.unref()
  }
  wasRead(): void { this.keep(this.waiting()) }
}
