import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addBoards, matchForm, pages, pagesDue } from '../src/boards.ts'
import { asksZone, zoneBox, zoneSaid } from '../src/time.ts'
import { callerOf } from './caller.ts'
import { aHunt } from './helpers.ts'

test('a form that asks for a time zone gets the name people use and the offset it is listed under, summer or winter', () => {
  const july = new Date('2026-07-01T12:00:00Z'), said = (z: string, at = july) => { const x = zoneSaid(z, at); return `${x.name} ${x.offset}` }
  assert.deepEqual(['America/Denver', 'America/Phoenix', 'America/New_York', 'Asia/Kolkata', 'Australia/Sydney', 'Europe/London'].map(z => said(z).split(' ').at(-1)), ['UTC-7', 'UTC-7', 'UTC-5', 'UTC+5:30', 'UTC+10', 'UTC+0'])
  assert.equal(said('America/Denver'), said('America/Denver', new Date('2026-01-05T12:00:00Z')))
  for (const q of ['what is your time zone', 'time zone', 'your timezone', 'which time zone are you based in', 'what timezone do you live in', 'which time zone would you be working from in this role']) assert.ok(asksZone(q), q)
  for (const q of ['are you based in a us equivalent timezone', 'are you willing to work est hours in your current time zone', 'which time zones can you overlap with', 'which location and timezone will you be working from']) assert.ok(!asksZone(q), q)
  const listed = ['UTC-12: Baker Island, Howland Island', 'UTC-11: American Samoa, Niue', 'UTC-10: Hawaii, Aleutian Islands', 'UTC-9: Alaska', 'UTC-8: Pacific Time (US West Coast)', 'UTC-7: Mountain Time (US), Arizona', 'UTC-6: Central Time (US), Mexico', 'UTC-5: Eastern Time (US), Colombia', 'UTC-4: Atlantic Time, Venezuela, Bolivia', 'UTC-3: Argentina, Brazil (east), Uruguay', 'UTC-2: South Georgia Islands', 'UTC-1: Azores, Cape Verde', 'UTC+0: UK, Ireland, Portugal, Ghana', 'UTC+1: Most of Western Europe, West Africa', 'UTC+2: Eastern Europe, Egypt, South Africa', 'UTC+3: Russia (west), Turkey, East Africa', 'UTC+4: Russia (central), UAE, Armenia', 'UTC+5: Pakistan, Kazakhstan (west)', 'UTC+5:30: India, Sri Lanka', 'UTC+6: Bangladesh, Kazakhstan (east)', 'UTC+7: Thailand, Vietnam, Indonesia (west)', 'UTC+8: China, Philippines, Singapore', 'UTC+9: Japan, Korea, Indonesia (east)', 'UTC+10: Australia (east), Papua New Guinea', 'UTC+11: Solomon Islands, Vanuatu', 'UTC+12: New Zealand, Fiji'], box = (z: string, of = listed) => zoneBox(zoneSaid(z, july), of)
  assert.deepEqual(['America/Denver', 'America/Phoenix', 'America/New_York', 'Asia/Kolkata', 'Europe/London'].map(z => box(z)), ['UTC-7: Mountain Time (US), Arizona', 'UTC-7: Mountain Time (US), Arizona', 'UTC-5: Eastern Time (US), Colombia', 'UTC+5:30: India, Sri Lanka', 'UTC+0: UK, Ireland, Portugal, Ghana'])
  assert.equal(box('America/Denver', ['Pacific', 'Mountain', 'Central', 'Eastern']), 'Mountain')
  assert.equal(box('America/Denver', ['(GMT-07:00) Denver', '(GMT-07:00) Phoenix', '(GMT-08:00) Los Angeles']), null, 'two could be theirs, so the agent picks')
})
test('the form reader fills it from their rules, unless they have said something else', () => {
  const { hunt } = aHunt(), q = { question: 'What is your time zone?', required: true, kind: 'select' as const, choices: ['UTC-8: Pacific Time', 'UTC-7: Mountain Time'], note: null }, filled = () => matchForm(hunt, [q])[0]!
  assert.deepEqual([filled().answer, filled().box, filled().sure], ['Mountain Time (UTC-7)', 'UTC-7: Mountain Time', true])
  hunt.saveAnswer({ question: 'What is your time zone?', answer: 'Pacific Time', said_by: 'you' })
  assert.equal(filled().answer, 'Pacific Time')
})
test('taking one off the list does only that, and reads no job boards', async () => {
  const { hunt } = aHunt(), asked: string[] = [], scan = await callerOf(hunt, 'scan_boards', (async (u: string) => { asked.push(String(u)); return new Response('{}') }) as never)
  hunt.setRules({ titles: ['Engineer'] })
  assert.equal(await scan({ remove: ['Python Job Board'] }), '- Python Job Board won\'t come up again'); assert.match(await scan({ looked: ['Elixir Jobs'] }), /^- Elixir Jobs opened/)
  assert.deepEqual(asked, [])
})

test('a careers page can be marked looked at by the page/N its list shows, or by its number', async () => {
  const { hunt } = aHunt(), scan = await callerOf(hunt, 'scan_boards', (async () => new Response('{}')) as never)
  await addBoards(hunt, ['Mercy Hospital https://mercy.wd1.myworkdayjobs.com/Careers', 'https://careers.lakeshore.org/search'], (async () => new Response('{}')) as never)
  const [a, b] = pages(hunt).map(p => p.id)
  assert.equal(await scan({ looked: [`page/${a}`, b, 'page/999'] }), `- page/${a} looked at. It comes back in three days\n- page/${b} looked at. It comes back in three days\n- there is no page/999`)
  assert.equal(pagesDue(hunt).length, 0)
})
