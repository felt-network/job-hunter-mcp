import assert from 'node:assert/strict'
import { test } from 'node:test'
import { basicAnswer, missingBasics } from '../src/basics.ts'
import { fits, searches } from '../src/boards.ts'
import { landOf } from '../src/land.ts'
import { aHunt } from './helpers.ts'

const at = (time_zone: string, ...places: string[]) => landOf({ time_zone, places }).name
test('the country comes from the time zone and the places, and stays American when nothing says otherwise', () => {
  assert.deepEqual([at('Europe/London', 'Manchester'), at('America/Denver', 'United States', 'Utah'), at('America/Toronto', 'Ottawa, ON'), at('America/New_York', 'London, UK'), at('UTC', 'Scotland'), at('UTC'), at('Europe/London', 'United States')], ['United Kingdom', 'United States', 'Canada', 'United States', 'United Kingdom', 'United States', 'United Kingdom'])
})
test('someone in Manchester is asked British questions, and the answers go on British forms only', () => {
  const uk = landOf({ time_zone: 'Europe/London', places: ['Manchester'] }), asks = missingBasics([], uk).map(b => b.question)
  for (const q of ['Postcode', 'Town or city', 'Are you legally allowed to work in the United Kingdom?']) assert.ok(asks.includes(q), q)
  const saved = [{ question: 'Are you legally allowed to work in the United Kingdom?', answer: 'Yes' }, { question: 'Town or city', answer: 'Manchester, UK' }, { question: 'Postcode', answer: 'M1 1AA' }], sure = (q: string) => { const a = basicAnswer(q, saved, uk); return a?.sure ? a.answer : null }
  assert.deepEqual(['Do you have the right to work in the UK?', 'Are you authorised to work in the United Kingdom?', 'City', 'Post code'].map(sure), ['Yes', 'Yes', 'Manchester', 'M1 1AA'])
  assert.deepEqual(['Do you have the right to work in the US?', 'Are you authorized to work in Germany?', 'State'].map(sure), [null, null, null])
  assert.equal(missingBasics(saved, uk).some(b => /work in|Town|Postcode/.test(b.question)), false)
})
test('her searches open in her own country, and a floor in pounds is not held against dollars', () => {
  const { hunt } = aHunt(); hunt.setRules({ time_zone: 'Europe/London', places: ['Manchester', 'United Kingdom'], titles: ['Marketing Executive'], pay_floor: 36_000 })
  const [s] = searches(hunt), url = (site: string) => decodeURIComponent(s!.links.find(l => l.site === site)!.url)
  assert.match(url('Indeed'), /^https:\/\/uk\.indeed\.com\/.*Manchester/); assert.match(url('LinkedIn'), /Manchester,\+United\+Kingdom/)
  const job = (currency: string, max: number) => fits(hunt, { key: 'a', company: 'A', role: 'Marketing Executive', url: 'https://a.test', place: 'Manchester', remote: false, posted: null, text: null, pay: { min: max, max, currency, per: 'year' } }).ok
  assert.deepEqual([job('GBP', 30_000), job('GBP', 40_000), job('USD', 30_000)], [false, true, true])
})
