import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changes, claimMoved, wordByWord } from '../src/changes.ts'
import { nextResume, proposeResume, settleResume } from '../src/resume.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

const OLD = 'Ana Ruiz\nDenver\nAcme, Engineer, 2021 to now\n- Built the booking page from nothing. Cut load time from 4 seconds to 1.\n- Sold the first plan without a sales call.\nBolt, Intern, 2020\n- Answered the phones.'
const NEW = 'Ana Ruiz\nDenver\nAcme, Engineer, 2021 to now\n• Built the booking page  from nothing. Cut load time from 4 seconds to 900 ms.\n- Led the move to TypeScript.\nBolt, Intern, 2020\n- Answered the phones.'

test('what changed is told line by line, beside what it said before, and a new bullet mark is no change', () => {
  assert.deepEqual(changes(OLD, NEW), [{ was: 'Cut load time from 4 seconds to 1.', now: 'Cut load time from 4 seconds to 900 ms.' }, { was: null, now: 'Led the move to TypeScript.' }, { was: 'Sold the first plan without a sales call.', now: null }])
  assert.deepEqual(changes(OLD, OLD.replace('now', ' now ').replace('- Sold', '* Sold').replace('Engineer, 2021', 'Engineer  2021')), [])
})
test('a reworded line shows only the words that differ, and one that may claim more or less comes first', () => {
  const show = (was: string, now: string) => wordByWord(was, now).map(p => (p.how === 'same' ? p.text : p.how === 'out' ? `[-${p.text}-]` : `[+${p.text}+]`)).join(' ')
  assert.equal(show('Memory is a graph, kept on disk and swept each night.', 'Memory is a graph, kept on disk.'), 'Memory is a graph, kept on disk. [-and swept each night.-]')
  assert.equal(show('Set product and pricing with Bo.', 'Set product direction with Bo.'), 'Set product [-and pricing-] [+direction+] with Bo.')
  assert.equal(show('Old', 'New'), '[-Old-] [+New+]')
  const moved = (was: string | null, now: string | null) => claimMoved({ was, now })
  assert.ok(moved('Shipped the shop.', 'Helped ship the shop.')); assert.ok(moved('Grew it to 300 shops.', 'Grew it to 400 shops.'))
  assert.ok(!moved('Built it using React.', 'Built it with React.')); assert.ok(!moved(null, 'Built it.')); assert.ok(!moved('Built it.', null))
})
test('an agent can change a resume, but only the person can make it theirs', async () => {
  const { hunt } = aHunt(), answers = await callerOf(hunt, 'answers'), today = await callerOf(hunt, 'today')
  assert.match(await answers({ op: 'resume', answer: NEW, why: 'Clearer.' }), /no resume here to change/)
  hunt.saveResume(OLD, 'you')
  assert.match(await answers({ op: 'resume', answer: NEW }), /If you changed it yourself, pass why/)
  assert.match(await answers({ op: 'resume', answer: 'Ana Ruiz', why: 'Shorter.' }), /only part of a resume/)
  const said = await answers({ op: 'resume', answer: NEW, why: 'A number and TypeScript.' })
  assert.match(said, /the 3 lines that changed.*keep sending theirs[^]*WAS: Cut load time from 4 seconds to 1\.\nNOW: [^]*NEW: Led the move[^]*OUT: Sold the first plan/)
  assert.equal(hunt.resume()!.text, OLD); assert.match(await answers({ op: 'resume' }), /Sold the first plan/); assert.match(await today({}), /YOUR CHANGED RESUME WAITS FOR THEIR YES/)
  settleResume(hunt, false)
  assert.equal(hunt.resume()!.text, OLD); assert.equal(nextResume(hunt), null); assert.match(await today({}), /THEY KEPT THEIR OWN RESUME on .*"A number and TypeScript\."/)
  assert.throws(() => settleResume(hunt, true), /no changed resume/)
  proposeResume(hunt, NEW, 'Again.'); settleResume(hunt, true)
  assert.deepEqual([hunt.resume()!.text, hunt.resume()!.by, nextResume(hunt)], [NEW, 'you', null]); assert.doesNotMatch(await today({}), /THEY KEPT|WAITS FOR THEIR YES/)
})
test('a newer resume from the person clears a change that was waiting', () => {
  const { hunt } = aHunt()
  hunt.saveResume(OLD, 'you'); proposeResume(hunt, NEW, 'Clearer.'); assert.equal(nextResume(hunt)!.changes.length, 3)
  hunt.saveResume(`${OLD}\n- Trained two new people.`, 'you'); assert.equal(nextResume(hunt), null)
})
