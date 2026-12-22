import { sayWhen, sideBySide } from '../src/time.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clock, localInput, useZone } from '../web/lib.ts'

test('the form to change a meeting opens on the time the page shows, whatever zone the computer is in', () => {
  const at = '2026-12-21T17:00:00.000Z'
  for (const [zone, shown, field] of [['America/Chicago', '11:00', '2026-12-21T11:00'], ['Asia/Tokyo', '2:00', '2026-12-22T02:00'], ['Europe/London', '5:00', '2026-12-21T17:00']] as const) {
    useZone(zone)
    assert.match(clock(at), new RegExp(`^${shown}`))
    assert.equal(localInput(at), field)
  }
})
test('two things at the same time stand side by side, and neither covers the other', () => {
  const at = (a: string, b: string) => ({ starts: `2026-03-04T${a}:00.000Z`, ends: `2026-03-04T${b}:00.000Z` }), day = [at('10:30', '11:30'), at('10:30', '11:00'), at('11:00', '11:30'), at('11:30', '12:00'), at('13:00', '14:00')]
  const m = sideBySide(day)
  assert.deepEqual(day.map(x => [m.get(x)!.at, m.get(x)!.of]), [[0, 2], [1, 2], [1, 2], [0, 1], [0, 1]])
  assert.equal(sideBySide([]).size, 0)
})

test('a time in a message reads the same on a Mac, whose date library writes "Thu, Mar 5 at 3:30 PM"', () => {
  const format = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format')!
  Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { configurable: true, get() { return () => 'Thu, Mar 5 at 3:30 PM MST' } })
  try { assert.equal(sayWhen('2026-03-05T22:30:00Z', 'America/Denver'), 'Thu, Mar 5, 3:30 PM MST') }
  finally { Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', format) }
})
