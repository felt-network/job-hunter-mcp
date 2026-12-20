import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importData, type ImportFile } from '../src/import.ts'
import { endsAt, ENOUGH_TALKS, USUAL, insights, insightsText, outcomes, quietBefore, replyCurve, wilson } from '../src/insights.ts'
import { aHunt } from './helpers.ts'

const day = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString()
const rows = (n: number, o: (i: number) => Partial<ImportFile['jobs'][number]> & { sent: number, reply?: number }): ImportFile => ({
  jobs: Array.from({ length: n }, (_, i) => { const { sent, reply, ...rest } = o(i); return { company: `C${i}-${JSON.stringify(rest.source)}`, role: 'Engineer', stage: reply === undefined ? 'applied' as const : 'talking' as const, applied_at: day(sent), events: reply === undefined ? [] : [{ at: day(sent + reply), kind: 'reply' as const, text: 'Hi' }], ...rest } }),
})

test('fewer than ten replies give no date to stop waiting', () => {
  const { hunt } = aHunt()
  importData(hunt, rows(40, i => ({ sent: 1, ...(i < 9 ? { reply: 3 } : {}) })))
  const i = insights(hunt)
  assert.equal(i.curve.most, null); assert.equal(i.quiet_is_measured, false)
})
test('applications sent yesterday don\'t make replies look rarer or faster than they are', () => {
  const { hunt } = aHunt()
  importData(hunt, rows(100, i => ({ sent: 5, ...(i < 20 ? { reply: 2 + i } : {}) })))
  const before = replyCurve(outcomes(hunt), hunt.now())
  importData(hunt, rows(300, i => ({ sent: 61.5, source: `new${i}` })))
  const after = replyCurve(outcomes(hunt), hunt.now())
  assert.deepEqual([after.half, after.most], [before.half, before.most])
})
test('a group is called better only when luck is an unlikely reason, and small groups are never judged', () => {
  const { hunt } = aHunt()
  importData(hunt, rows(200, i => ({ sent: 2, source: 'Board', ...(i % 25 === 0 ? { reply: 4 } : {}) })))
  importData(hunt, rows(40, i => ({ sent: 2, source: 'Referral', ...(i % 2 === 0 ? { reply: 4 } : {}) })))
  importData(hunt, rows(3, () => ({ sent: 2, source: 'Fair', reply: 4 })))
  const by = Object.fromEntries(insights(hunt).rates.groups.find(g => g.by === 'Where you found it')!.rates.map(r => [r.label, r.call]))
  assert.deepEqual(by, { Referral: 'better', Board: 'worse', Fair: 'few' })
})
test('a lead that luck could explain is called one, with how many more would settle it', () => {
  const { hunt } = aHunt()
  importData(hunt, rows(400, i => ({ sent: 2, source: 'Board', ...(i % 50 === 0 ? { reply: 4 } : {}) })))
  importData(hunt, rows(48, i => ({ sent: 2, source: 'Referral', ...(i % 12 === 0 ? { reply: 4 } : {}) })))
  const i = insights(hunt), r = i.rates.groups.find(g => g.by === 'Where you found it')!.rates.find(x => x.label === 'Referral')!
  assert.deepEqual([r.call, r.low > i.rates.overall.rate], ['ahead', true])
  assert.ok(r.more! > 0 && wilson(r.rate * (r.n + r.more!), r.n + r.more!, 2.576)[0] > i.rates.overall.rate)
  assert.match(insightsText(i), /Referral: 4 of 48 .*ahead, but it could be luck\. If that holds, about \d+ more/)
})
test('every application lands in exactly one place in the flow', () => {
  const { hunt } = aHunt()
  importData(hunt, rows(50, i => ({ sent: i, ...(i % 7 === 0 ? { reply: 3 } : {}) })))
  importData(hunt, { jobs: [{ company: 'Z', role: 'E', stage: 'rejected', applied_at: day(3) }] })
  const f = insights(hunt).flow
  assert.equal(f.nodes.filter(n => n.col === 4).reduce((a, n) => a + n.n, 0), 51)
})
test('with nothing sent it says so rather than showing zeros', () => {
  assert.match(insightsText(insights(aHunt().hunt)), /Nothing has been applied to yet/)
})
test('the counts on every page agree with the picture of where applications went', () => {
  const { hunt } = aHunt()
  importData(hunt, rows(60, i => ({ sent: i, ...(i % 5 === 0 ? { reply: 2 } : {}) })))
  hunt.book({ title: 'Old thread, booked', starts: '2026-03-05T11:00', minutes: 30, who: 'agent', job_id: hunt.allJobs()[0]!.id })
  const i = insights(hunt), n = hunt.tabCounts(quietBefore(hunt.now(), i.quiet_after)), at = (id: string) => i.flow.nodes.find(x => x.id === id)?.n ?? 0
  assert.deepEqual([at('waiting'), at('quiet'), at('open'), at('no')], [n.waiting, n.quiet, n.talking + n.interviewing + n.offer, n.rejected])
  assert.equal(n.open, n.saved + n.waiting + n.talking + n.interviewing + n.offer)
})
test('after the talks: who said no and how soon, and what they asked can be added long after', () => {
  const { hunt, clock } = aHunt(), ids = Array.from({ length: 6 }, (_, i) => hunt.saveJob({ company: `Co ${i}`, role: 'Engineer' }, 'agent').job.id), say = (id: number, kind: 'interviewed' | 'rejected', text: string) => hunt.log({ job_id: id, kind, text, who: 'agent' })
  for (const id of ids) say(id, 'interviewed', 'First call')
  clock.now = '2026-03-08T17:00:00.000Z'
  for (const id of ids.slice(0, 5)) say(id, 'rejected', 'No')
  const at = (id: number) => insights(hunt).talks.find(t => t.job_id === id)!
  assert.deepEqual([at(ids[0]!).end, at(ids[5]!).end, at(ids[5]!).days, at(ids[0]!).asked], ['no', 'open', null, null])
  assert.ok(at(ids[0]!).days! > 0)
  hunt.log({ job_id: ids[0]!, kind: 'note', text: 'Remembered one.', who: 'agent', asked: 'Why us?' })
  hunt.theyAsked(ids[0]!, 'Pay? (Hard)')
  assert.equal(at(ids[0]!).asked, 'Why us?\nPay? (Hard)')
  assert.equal(hunt.asked().length, 1)
  assert.match(insightsText(insights(hunt)), /6 companies, 5 finished: 5 said no.*No offer yet is common at this point: employers talk to 9 to 20 people for each one they hire[^]*Don't tell them their interviews are the problem\.[^]*5 of the 5 noes[^]*That is usual: about 35 in 100 people get past one[^]*Nothing is saved about what these asked: #/)
  const { job } = hunt.saveJob({ company: 'New', role: 'Engineer' }, 'agent')
  assert.throws(() => hunt.theyAsked(job.id, 'Why?'), /talked to New yet/)
})

test('only after more talks than most people need are the interviews called the part to work on', () => {
  const { hunt, clock } = aHunt(), ids = Array.from({ length: USUAL.long }, (_, i) => hunt.saveJob({ company: `Co ${i}`, role: 'Engineer' }, 'agent').job.id), end = (some: number[]) => { for (const id of some) hunt.log({ job_id: id, kind: 'rejected', text: 'No', who: 'agent' }); return insightsText(insights(hunt)) }
  for (const id of ids) hunt.log({ job_id: id, kind: 'interviewed', text: 'First call', who: 'agent' })
  clock.now = '2026-03-08T17:00:00.000Z'
  assert.doesNotMatch(end(ids.slice(0, ENOUGH_TALKS - 1)), /No offer yet|part to work on/)
  assert.match(end(ids.slice(ENOUGH_TALKS - 1, USUAL.long - 1)), /14 finished.*is common at this point/)
  assert.match(end(ids.slice(USUAL.long - 1)), /15 finished.*more talks than most people need for an offer, so the interviews look like the part to work on now/)
})

test('where the noes come: after one talk, or after getting further, and nothing said on too few', () => {
  const talk = (end: 'no' | 'open', times: number) => ({ job_id: 1, company: 'A', role: 'B', at: '', times, said: '', asked: null, end, days: null })
  assert.deepEqual(endsAt([talk('no', 1), talk('no', 1), talk('no', 1), talk('no', 2), talk('open', 1)]), { no: 4, first: 3, where: 'first' })
  assert.equal(endsAt([talk('no', 2), talk('no', 3), talk('no', 2), talk('no', 1)]).where, 'later')
  assert.equal(endsAt([talk('no', 1), talk('no', 1), talk('no', 2), talk('no', 2)]).where, null)
  assert.equal(endsAt([talk('no', 1), talk('no', 1), talk('no', 1)]).where, null)
})
