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
