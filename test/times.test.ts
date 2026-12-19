import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openDb } from '../src/db.ts'
import { fillDemo } from '../src/demo.ts'
import { Hunt } from '../src/hunt.ts'
import { firstRules } from '../src/rules.ts'
import { localDate, localTime, parseWhen, wallToUtc } from '../src/time.ts'
import { aHunt, anOldFile, NOW, ZONE } from './helpers.ts'

test('a clock time becomes the right moment on both sides of the clocks changing', () => {
  assert.equal(wallToUtc('2026-03-07', '10:00', ZONE).toISOString(), '2026-03-07T17:00:00.000Z')
  assert.equal(wallToUtc('2026-03-09', '10:00', ZONE).toISOString(), '2026-03-09T16:00:00.000Z')
  assert.equal(wallToUtc('2026-11-02', '10:00', 'Europe/London').toISOString(), '2026-11-02T10:00:00.000Z')
  assert.equal(parseWhen('2026-03-09T15:00+00:00', ZONE).toISOString(), '2026-03-09T15:00:00.000Z')
  assert.throws(() => parseWhen('tomorrow at 3', ZONE), /not a time/)
})
test('free times keep to the hours, the days and the half hours, and leave a gap around what is booked', () => {
  const { hunt } = aHunt()
  hunt.setRules({ hours: { thu: { from: '10:00', until: '13:00' } }, gap_minutes: 15 })
  hunt.book({ title: 'Acme', starts: '2026-03-05T11:00', minutes: 30, who: 'agent' })
  const at = hunt.freeTimes({ minutes: 30, from: '2026-03-05', to: '2026-03-05' }).map(f => localTime(new Date(f.starts), ZONE))
  assert.deepEqual(at, ['10:00', '12:00', '12:30'])
  assert.deepEqual(hunt.freeTimes({ minutes: 30, from: '2026-03-07', to: '2026-03-08' }), [])
})
test('a time promised to one person is not offered to another, and is let go when they pick', () => {
  const { hunt } = aHunt()
  const { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  hunt.holdTimes({ person: 'Ana', job_id: job.id, slots: [{ starts: '2026-03-05T11:00', minutes: 30 }, { starts: '2026-03-06T11:00', minutes: 30 }] })
  assert.throws(() => hunt.holdTimes({ person: 'Ben', slots: [{ starts: '2026-03-05T11:00', minutes: 30 }] }), /offered to Ana/)
  assert.throws(() => hunt.book({ title: 'Other', starts: '2026-03-06T11:00', minutes: 30, who: 'agent' }), /offered to Ana/)
  hunt.book({ title: 'Acme call', starts: '2026-03-05T11:00', minutes: 30, who: 'agent', job_id: job.id })
  assert.equal(hunt.holds().length, 0)
  assert.equal(hunt.job(job.id).stage, 'interviewing')
})
test('a booking outside the hours needs the person to have said yes, and their words are kept', () => {
  const { hunt } = aHunt()
  const { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  assert.throws(() => hunt.book({ title: 'Acme', starts: '2026-03-05T08:30', minutes: 30, who: 'agent', job_id: job.id }), /before 10:00/)
  hunt.book({ title: 'Acme', starts: '2026-03-05T08:30', minutes: 30, who: 'agent', job_id: job.id, anyway: '"8:30 is fine just this once"' })
  assert.match(hunt.jobEvents(job.id).at(-1)!.text, /just this once/)
})
test('something on the calendar blocks a time, but an all-day entry does not', () => {
  const { hunt } = aHunt()
  hunt.setBusy('mine', [{ uid: 'a', title: 'Dentist', starts: '2026-03-05T18:00:00.000Z', ends: '2026-03-05T19:00:00.000Z', all_day: 0 }, { uid: 'b', title: 'Birthday', starts: '2026-03-06T07:00:00.000Z', ends: '2026-03-07T07:00:00.000Z', all_day: 1 }])
  assert.throws(() => hunt.book({ title: 'Acme', starts: '2026-03-05T11:30', minutes: 30, who: 'agent' }), /Dentist/)
  assert.equal(hunt.book({ title: 'Acme', starts: '2026-03-06T11:30', minutes: 30, who: 'agent' }).state, 'booked')
})
test('a day with shorter hours keeps its afternoon, and the other days keep theirs', () => {
  const { hunt } = aHunt()
  hunt.setRules({ hours: { wed: { from: '10:00', until: '12:30' } } })
  const last = (day: string) => localTime(new Date(hunt.freeTimes({ minutes: 30, from: day, to: day }).at(-1)!.starts), ZONE)
  assert.deepEqual([last('2026-03-10'), last('2026-03-11')], ['16:30', '12:00'])
  assert.throws(() => hunt.book({ title: 'Acme', starts: '2026-03-11T13:30', minutes: 60, who: 'agent' }), /done on a Wednesday/)
  assert.throws(() => hunt.holdTimes({ person: 'Ana', slots: [{ starts: '2026-03-11T13:30', minutes: 30 }] }), /done on a Wednesday/)
})
test('hours saved before each day had its own carry over', () => {
  const { hours: _, ...rules } = firstRules(ZONE)
  const path = anOldFile(2, (db) => { db.prepare('insert into settings values (?, ?)').run('rules', JSON.stringify({ ...rules, name: 'Sam', days_off: ['2026-12-25'], meet_from: '11:00', meet_until: '15:00', meet_days: [2, 6] })) })
  const db = openDb(path), now = new Hunt(db).rules()
  assert.deepEqual(now.hours, { sun: null, mon: null, tue: { from: '11:00', until: '15:00' }, wed: null, thu: null, fri: null, sat: { from: '11:00', until: '15:00' } })
  assert.deepEqual([now.name, now.days_off], ['Sam', ['2026-12-25']])
  db.close()
})
test('the made-up hunt opens on any day of the year, with nothing on an afternoon she keeps free', () => {
  for (let i = 0; i < 366; i += 3) {
    const { hunt } = aHunt(new Date(Date.UTC(2026, 10, 20 + i, 18)).toISOString())
    fillDemo(hunt)
    const rows = [...hunt.meetings('2026-01-01T00:00:00.000Z', '2029-01-01T00:00:00.000Z').filter(m => m.state === 'booked'), ...hunt.holds()]
    assert.equal(rows.length, 4)
    for (const x of rows) assert.deepEqual(hunt.outsideHours(x.starts, x.ends), [])
  }
})
test('hours nobody has said are only a guess, and no time is offered on a guess', () => {
  const hunt = new Hunt(openDb(':memory:'), () => new Date(NOW), ZONE), slots = [{ starts: '2026-03-05T11:00', minutes: 30 }]
  hunt.setRules({ name: 'Sam', titles: ['Accountant'] })
  assert.equal(hunt.hoursGuessed(), true)
  assert.throws(() => hunt.holdTimes({ person: 'Ann', slots }), /how early and how late/)
  hunt.setRules({ hours: { thu: { until: '11:30' } } })
  assert.deepEqual([hunt.rules().hours.thu, hunt.hoursGuessed()], [{ from: '09:00', until: '11:30' }, true])
  hunt.setRules({ hours: { mon: { from: '08:00', until: '11:00' } } }); hunt.setRules({ name: 'Samantha' })
  assert.equal(hunt.hoursUnsaid(), 'how early and how late on tue, wed, fri; how early on thu')
  assert.throws(() => hunt.holdTimes({ person: 'Ann', slots }), /how early on thu/)
  assert.ok(hunt.freeTimes({ minutes: 30 }).every(f => localDate(new Date(f.starts), ZONE) === '2026-03-09'))
  hunt.setRules({ hours: { thu: { from: '09:00' } } })
  assert.equal(hunt.holdTimes({ person: 'Ann', slots }).length, 1)
  hunt.setRules({ hours: { tue: { from: '16:30' }, wed: null, fri: { from: '16:30' }, sat: { until: '12:00' } } })
  hunt.setRules({ hours: { tue: { until: '19:00' }, fri: { until: '19:00' }, sat: { from: '08:00' } } })
  assert.equal(hunt.hoursUnsaid(), null)
  const before = anOldFile(7, (db) => { db.prepare("insert into settings (key, value) values ('rules', ?)").run(JSON.stringify({ ...hunt.rules() })) })
  assert.equal(new Hunt(openDb(before), () => new Date(NOW), ZONE).hoursGuessed(), false)
})
test('a call that was due and that nobody has reported on is written down as a question, not as an interview', () => {
  const { hunt } = aHunt('2026-12-19T11:00:00.000Z'), { job } = hunt.saveJob({ company: 'Harbor', role: 'Engineer' }, 'agent')
  hunt.setRules({ agent_books: 'asks' })
  hunt.noteJob(job.id, 'Ask them:\n- Who leads the team?', 'agent')
  hunt.log({ job_id: job.id, kind: 'reply', text: 'I just jumped on the link', who: 'agent', at: '2026-12-17T14:20', needs_reply: true })
  const m = hunt.book({ title: 'Harbor, first call', starts: '2026-12-17T14:15', minutes: 15, who: 'agent', job_id: job.id })
  assert.deepEqual([hunt.unfinishedMeetings().map(x => x.id), m.cal_state, hunt.jobEvents(job.id).some(e => e.kind === 'interviewed'), hunt.owedReplies().length], [[m.id], 'none', false, 1])
  assert.ok(hunt.job(job.id).notes, 'notes for the next talk stay with the job')
  assert.equal(hunt.job(job.id).stage, 'talking')
  hunt.finishMeeting(m.id, 'missed', '', 'you')
  assert.equal(hunt.jobEvents(job.id).some(e => e.kind === 'interviewed'), false)
  hunt.log({ job_id: job.id, kind: 'interviewed', text: 'You talked', who: 'agent', at: '2026-12-18T14:00' })
  const { job: two } = hunt.saveJob({ company: 'Oak', role: 'Engineer' }, 'agent'), n = hunt.book({ title: 'Oak, call', starts: '2026-12-18T10:00', minutes: 30, who: 'agent', job_id: two.id })
  hunt.finishMeeting(n.id, 'done', 'Went well', 'you')
  assert.deepEqual([hunt.job(two.id).stage, hunt.jobEvents(two.id).some(e => e.kind === 'interviewed')], ['interviewing', true])
  assert.throws(() => hunt.book({ title: 'Harbor', starts: '2026-12-18T13:30', minutes: 30, who: 'agent', job_id: job.id }), /already logged/)
  assert.throws(() => hunt.book({ title: 'Harbor', starts: '2026-09-18T13:30', minutes: 30, who: 'agent', job_id: job.id }), /two months/)
})

test('a lunch break and after work are both offered, and nothing between them', () => {
  const { hunt } = aHunt(), thu = (xs: { starts: string }[]) => xs.map(x => localTime(new Date(x.starts), ZONE))
  hunt.setRules({ hours: { thu: { from: '15:30', until: '17:00', also: { from: '11:30', until: '12:00' } } } })
  const day = '2026-03-05'
  assert.deepEqual(thu(hunt.freeTimes({ minutes: 30, from: day, to: day })), ['11:30', '15:30', '16:00', '16:30'])
  assert.deepEqual(thu(hunt.freeTimes({ minutes: 45, from: day, to: day })), ['15:30', '16:00'])
  assert.throws(() => hunt.book({ title: 'x', starts: `${day}T13:00`, minutes: 30, who: 'agent' }), /doesn't fit in 11:30 to 12:00 or 15:30 to 17:00/)
  assert.equal(hunt.setRules({ hours: { thu: { until: '18:00' } } }).hours.thu!.also!.from, '11:30')
  assert.throws(() => hunt.setRules({ hours: { thu: { from: '11:45' } } }), /overlap/)
  assert.equal(hunt.setRules({ hours: { thu: { also: null } } }).hours.thu!.also, null)
})
test('a lunch break somebody named is offered while the end of the day is still a guess', () => {
  const { hunt } = { hunt: new Hunt(openDb(':memory:'), () => new Date(NOW), ZONE) }
  hunt.setRules({ time_zone: ZONE, hours: { thu: { from: '15:30', also: { from: '11:30', until: '12:00' } } } })
  const free = hunt.freeTimes({ minutes: 30 }).map(x => localTime(new Date(x.starts), ZONE))
  assert.ok(free.length > 0 && free.every(t => t === '11:30'), free.join())
  assert.match(hunt.hoursUnsaid()!, /how late on thu/)
  assert.equal(hunt.holdTimes({ person: 'Ann', slots: [{ starts: hunt.freeTimes({ minutes: 30 })[0]!.starts, minutes: 30 }] }).length, 1)
})
