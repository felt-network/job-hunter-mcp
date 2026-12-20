import type { ComponentChildren, JSX } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import type { Told } from '../src/basics.ts'

export function Problem({ children }: { children: ComponentChildren }) { return children ? <p class="problem" role="alert">{children}</p> : null }

export function Field({ label, hint, ...p }: { label: string, hint?: ComponentChildren } & JSX.IntrinsicElements['input']) {
  const id = useId()
  return <div class="field"><label for={id}>{label}</label><input id={id} aria-describedby={hint ? `${id}h` : undefined} {...p} />{hint && <small id={`${id}h`}>{hint}</small>}</div>
}
export function Area({ label, hint, ...p }: { label: string, hint?: ComponentChildren } & JSX.IntrinsicElements['textarea']) {
  const id = useId()
  return <div class="field"><label for={id}>{label}</label><textarea id={id} rows={4} aria-describedby={hint ? `${id}h` : undefined} {...p} />{hint && <small id={`${id}h`}>{hint}</small>}</div>
}
export function Pick({ label, hint, options, ...p }: { label: string, hint?: ComponentChildren, options: [string, string][] } & JSX.IntrinsicElements['select']) {
  const id = useId()
  return <div class="field"><label for={id}>{label}</label><select id={id} aria-describedby={hint ? `${id}h` : undefined} {...p}>{options.map(([v, t]) => <option value={v} selected={v === p.value}>{t}</option>)}</select>{hint && <small id={`${id}h`}>{hint}</small>}</div>
}

export function Sheet({ title, sub, onClose, children }: { title: string, sub?: ComponentChildren, onClose: () => void, children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.querySelector('h2')?.focus(); return () => d.close() }, [])
  return (
    <dialog ref={ref} class="sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div class="sheet-in">
        <header><div><h2 id={id} tabIndex={-1}>{title}</h2>{sub && <p class="mute">{sub}</p>}</div><button class="plain" onClick={onClose}>Close</button></header>
        {children}
      </div>
    </dialog>
  )
}

async function copy(text: string): Promise<void> {
  if (window.isSecureContext) return navigator.clipboard.writeText(text)
  const t = document.createElement('textarea')
  t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove()
}
export function Copy({ text, label = 'Copy', kind = 'small' }: { text: string, label?: string, kind?: 'small' | 'ink' }) {
  const [done, setDone] = useState(false)
  return <button type="button" class={kind} onClick={() => { void copy(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1800) }) }}>{done ? 'Copied' : label}</button>
}
export const Code = ({ children }: { children: string }) => <div class="code"><pre><code>{children}</code></pre><Copy text={children} /></div>
export const Loading = () => <p class="mute loading">One moment…</p>

export const formData = (e: Event): Record<string, string> => { e.preventDefault(); return Object.fromEntries([...new FormData(e.currentTarget as HTMLFormElement)].map(([k, v]) => [k, String(v).trim()])) }
export const filled = (d: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(d).filter(([, v]) => v !== ''))

export const Answers = ({ form }: { form: Told[] }) => <dl class="right">{form.map(t => <div key={t.question}><dt>{t.question}</dt><dd class={t.theirs || t.answer.length > 160 ? 'long' : ''}>{t.theirs && <b>You write this one. Some notes to start from:</b>}<span>{t.answer}</span>{!t.theirs && t.answer.length > 4 && <Copy text={t.answer} />}</dd></div>)}</dl>
