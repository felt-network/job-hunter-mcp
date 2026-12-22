import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarFile } from '../src/calendar/ics.ts'
import { goThere, leaveBy } from '../src/text.ts'
import { aHunt } from './helpers.ts'

test('a place they go to is told apart from a link, a phone and a call', () => {
  for (const link of ['1200 Capital Blvd, Raleigh, NC 27603', "Gaylor's shop on Capital Blvd, Raleigh (get the street number from Denise)", 'In person at their office', 'Front desk, Duke Raleigh Hospital']) assert.equal(goThere({ link, travel: null }), true, link)
  for (const link of ['https://meet.example.com/office', '919-555-0148', 'They call your phone', 'Video call with the shop', 'Phone, from their Raleigh office', null]) assert.equal(goThere({ link, travel: null }), false, String(link))
})
test('the trip sets when to leave and the pop-ups, and nothing is booked on top of it', () => {
  const { hunt } = aHunt()
  const day = '2026-03-10'
  const m = hunt.book({ title: 'Gaylor, meet Rick', starts: `${day}T11:00`, minutes: 30, who: 'agent', link: '1200 Capital Blvd, Raleigh' })
  assert.deepEqual(JSON.parse(m.alerts), [16 * 60, 120])
  const known = hunt.changeMeeting(m.id, { travel: 45, who: 'you' })
  assert.deepEqual(JSON.parse(known.alerts), [16 * 60, 85, 55]); assert.equal(Date.parse(m.starts) - Date.parse(leaveBy(known)!), 55 * 60_000)
  assert.match(calendarFile([known], 'Interviews'), /Where: 1200 Capital Blvd/); assert.doesNotMatch(calendarFile([known], 'Interviews'), /Join:/)
  assert.throws(() => hunt.book({ title: 'Acme, call', starts: `${day}T12:00`, minutes: 30, who: 'agent', link: 'https://x.test/a' }), /Gaylor, meet Rick/)
  assert.throws(() => hunt.book({ title: 'Duke, in person', starts: `${day}T13:00`, minutes: 30, who: 'agent', link: 'Their office', travel: 100 }), /Gaylor, meet Rick/)
  assert.ok(hunt.freeTimes({ minutes: 30, limit: 400 }).every(f => Date.parse(f.starts) >= Date.parse(m.ends) + 45 * 60_000 || Date.parse(f.ends) <= Date.parse(m.starts) - 45 * 60_000))
  const call = hunt.changeMeeting(m.id, { link: 'https://x.test/b', who: 'you' })
  assert.equal(call.travel, null); assert.deepEqual(JSON.parse(call.alerts), hunt.rules().alerts)
})

test('with early_start, a call at :15 shows on their calendar from the :00 before, with the real time in its title', () => {
  const { hunt } = aHunt()
  hunt.setRules({ time_zone: 'America/Denver' })
  const odd = hunt.book({ title: 'Motion, intro call', starts: '2026-03-04T12:15', minutes: 30, who: 'agent' }), even = hunt.book({ title: 'Acme, call', starts: '2026-03-04T14:30', minutes: 30, who: 'agent' })
  assert.equal(hunt.forCalendar(odd).starts, odd.starts)
  hunt.setRules({ early_start: true })
  const shown = hunt.forCalendar(odd)
  assert.equal(shown.starts, '2026-03-04T19:00:00.000Z')
  assert.equal(shown.ends, odd.ends)
  assert.equal(shown.title, 'Motion, intro call (starts 12:15 PM)')
  assert.equal(hunt.forCalendar(even), even)
  assert.equal(hunt.meeting(odd.id).starts, odd.starts)
  const file = calendarFile([shown], 'Job hunt')
  assert.match(file, /DTSTART:20260304T190000Z/)
  assert.match(file, /SUMMARY:Motion\\?, intro call \(starts 12:15 PM\)/)
})
