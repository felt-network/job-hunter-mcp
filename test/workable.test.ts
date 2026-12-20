import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addBoards, matchForm, readForm, scan } from '../src/boards.ts'
import { asks, fromWorkable } from '../src/workable.ts'
import { aHunt, answerWith } from './helpers.ts'

const broad = (p: string) => /united states|canada|^us$/i.test(p)
const job = (n: number, title: string, company: string, town: string, more = {}) => ({ uid: String(n), title, url: `https://jobs.workable.com/view/Ab${n}/some-title-${n}?utm_medium=mcp`, description: 'Say "hello" to every guest. \\--- ', requirements: '-   **Experience:** 1 year at a desk', benefits: '_$41,000 - $45,000 a year_', location: `${town}, Idaho, United States`, workplace: 'on_site', company: { name: company }, ...more })
type Said = { query: string, location: string, workplace?: string[], day_range: number }
function workable(jobs: object[] | number | ((a: Said) => object[]), rest: Record<string, unknown> = {}): { get: typeof fetch, said: Said[] } {
  const said: Said[] = [], others = answerWith(rest)
  return { said, get: (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url) !== 'https://jobs.workable.com/mcp') return others(url)
    if (init?.method !== 'POST') return new Response('', { status: 405 })
    const m = JSON.parse(String(init.body)) as { id?: number, method: string, params: { protocolVersion: string, arguments: Said } }, answer = (result: object) => new Response(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }), { headers: { 'content-type': 'application/json' } })
    if (m.method === 'initialize') return answer({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'workable-jobs', version: '1' } })
    if (m.method !== 'tools/call') return new Response(null, { status: 202 })
    said.push(m.params.arguments)
    if (typeof jobs === 'function') return answer({ content: [{ type: 'text', text: JSON.stringify({ jobs: jobs(m.params.arguments) }) }] })
    return typeof jobs === 'number' ? new Response('', { status: jobs }) : answer({ content: [{ type: 'text', text: JSON.stringify({ totalItems: jobs.length, jobs }) }] })
  }) as typeof fetch }
}

test('it asks about their towns first, and for remote work in their country', () => {
  const at = (places: string[], remote: 'only' | 'any', titles = ['Office Manager']) => asks({ places, remote }, titles, broad)
  assert.deepEqual(at(['Boise, ID', 'Canada'], 'only'), [{ query: 'Office Manager', location: 'Canada', workplace: ['remote'] }])
  assert.deepEqual(at(['Boise, ID', 'US'], 'any'), [{ query: 'Office Manager', location: 'Boise, ID' }, { query: 'Office Manager', location: 'United States', workplace: ['remote'] }])
  assert.deepEqual(at(['United States'], 'any'), [{ query: 'Office Manager', location: 'United States' }])
  assert.equal(at(['A', 'B', 'C', 'D'], 'any', ['One', 'Two', 'Three', 'Four', 'Five']).length, 12)
  assert.deepEqual(at([], 'any'), [])
})
test('a job comes with its words as plain text, its pay, and the link as Workable gave it', () => {
  const [l] = fromWorkable([job(1, 'Office Manager ', 'Alder Dental', 'Boise')], null)
  assert.deepEqual([l!.key, l!.role, l!.place, l!.remote, l!.posted, l!.pay!.max, l!.url.endsWith('?utm_medium=mcp')], ['workable-view:Ab1', 'Office Manager', 'Boise, Idaho, United States', false, null, 45_000, true])
  assert.match(l!.text!, /^- Experience: 1 year at a desk$/m); assert.match(l!.text!, /^\$41,000 - \$45,000 a year$/m); assert.doesNotMatch(l!.text!, /\\/)
})
test('with no employers followed, a scan still finds jobs, under their floor left out, and none twice', async () => {
  const { hunt } = aHunt(); hunt.setRules({ titles: ['Office Manager'], places: ['Boise, ID'], pay_floor: 42_000 })
  const jobs = [job(1, 'Office Manager', 'Alder Dental', 'Boise'), job(2, 'Office Manager', 'Low Pay', 'Boise', { benefits: '$30,000 - $32,000 a year' }), job(3, 'Office Manager', 'Beans', 'Boise'), job(4, 'Office Manager', 'Kept', 'Boise'), job(5, 'Welder', 'Forge', 'Boise')]
  hunt.saveJob({ company: 'Kept', role: 'Office Manager', url: 'https://kept.example/1' }, 'agent')
  const beans = { name: 'Beans', jobs: [{ title: 'Office Manager', shortcode: 'B1', locations: [{ city: 'Boise', region: 'Idaho', country: 'United States' }], description: '<p>Run the office.</p>' }] }
  const w = workable(jobs), alone = await scan(hunt, { limit: 10 }, w.get)
  assert.deepEqual(w.said, [{ query: 'Office Manager', location: 'Boise, ID', day_range: 60 }])
  assert.deepEqual([alone.read, alone.searched, alone.found.map(f => f.company).sort(), alone.left_out['pay']], [0, { asked: 1, jobs: 5, days: 60, trouble: null }, ['Alder Dental', 'Beans'], 1])
  const { hunt: other } = aHunt(), both = workable(jobs, { 'accounts/beans': beans }).get; other.setRules({ titles: ['Office Manager'], places: ['Boise, ID'] }); await addBoards(other, ['workable/beans'], both)
  assert.deepEqual((await scan(other, { limit: 10 }, both)).found.filter(f => f.company === 'Beans').map(f => f.url), ['https://apply.workable.com/beans/j/B1/'])
})
test('a suburb Workable counts as near their town is kept, and another state is not', async () => {
  const { hunt } = aHunt(); hunt.setRules({ titles: ['Office Manager'], places: ['Boise, ID'] })
  const r = await scan(hunt, { limit: 10 }, workable([job(1, 'Office Manager', 'Alder', 'Meridian'), job(2, 'Office Manager', 'Far', 'x', { location: 'Montgomery, Alabama, United States' })]).get)
  assert.deepEqual([r.found.map(f => f.company), r.left_out['place']], [['Alder'], 1])
})
test('where two months bring only a few, it looks back a year, and the older ones come last and say so', async () => {
  const fresh = job(1, 'Office Manager', 'New', 'Boise'), old = job(2, 'Office Manager', 'Old', 'Boise'), many = [1, 2, 3, 4, 5].map(n => job(n, 'Office Manager', `Shop ${n}`, 'Boise'))
  const { hunt } = aHunt(); hunt.setRules({ titles: ['Office Manager'], places: ['Boise, ID'] })
  const r = await scan(hunt, { limit: 10 }, workable(a => (a.day_range > 60 ? [old, fresh] : [fresh])).get); assert.deepEqual(r.found.map(f => [f.company, f.aged ?? false]), [['New', false], ['Old', true]])
  const { hunt: other } = aHunt(), w = workable(many); other.setRules({ titles: ['Office Manager'], places: ['Boise, ID'] }); await scan(other, { limit: 10 }, w.get); assert.equal(w.said.length, 1)
})
test('asked for the last week, it asks Workable for the last week', async () => {
  const { hunt } = aHunt(), w = workable([]); hunt.setRules({ titles: ['Office Manager'], places: ['Boise, ID'] })
  await scan(hunt, { limit: 5, since: new Date(hunt.now().getTime() - 7 * 86_400_000).toISOString() }, w.get); assert.deepEqual(w.said.map(s => s.day_range), [7])
})
test('when Workable asks for a pause or is down, it stops, says so, and the rest of the scan goes on', async () => {
  const { hunt } = aHunt(); hunt.setRules({ titles: ['Office Manager', 'Bookkeeper'], places: ['Boise, ID'] })
  const busy = workable(429), r = await scan(hunt, { limit: 5 }, busy.get); assert.deepEqual([r.searched!.trouble, busy.said.length], ['it asked for a pause', 1])
  assert.equal((await scan(hunt, { limit: 5 }, answerWith({}))).searched!.trouble, 'it answered 404')
})

test('a Workable form is read like the others: its questions, its boxes, and a rule about AI in the posting', async () => {
  const f = (id: string, type: string, label: string, required = true, more = {}) => ({ id, type, label, required, ...more })
  const form = [
    { name: 'Personal information', fields: [f('firstname', 'text', 'First name'), f('phone', 'phone', 'Phone', false, { helper: 'The hiring team may use this number.' }), f('avatar', 'file', 'Photo', false), f('resume', 'file', 'Resume')] },
    { name: 'Profile', fields: [f('education', 'group', 'Education', false, { fields: [f('school', 'text', 'School')] }), f('summary', 'paragraph', 'Summary', false)] },
    { name: 'Details', fields: [f('QA_1', 'boolean', 'Will you now or in the future require visa sponsorship?'), f('CA_2', 'dropdown', 'How did you hear about us?', true, { options: [{ name: '1', value: 'Job board' }, { name: '2', value: 'Other' }] }), f('QA_3', 'file', 'Please upload a file containing 2-3 professional references')] },
  ]
  const get = answerWith({ 'jobs/AB12/form': form, 'accounts/alder/jobs/AB12': { title: 'Office Manager', description: '<p>Run the office.</p>', requirements: '<p>Please do not use AI to write your answers.</p>', benefits: '' } }), at = { ats: 'workable' as const, board: 'alder', id: 'AB12' }
  const r = await readForm(at, get); assert.ok(r?.open)
  assert.deepEqual(r.questions.map(q => [q.question, q.required, q.choices.join('/')]), [['First name', true, ''], ['Phone', false, ''], ['Resume', true, ''], ['Will you now or in the future require visa sponsorship?', true, 'Yes/No'], ['How did you hear about us?', true, 'Job board/Other'], ['Please upload a file containing 2-3 professional references', true, '']])
  assert.equal(r.questions[1]!.note, null)
  assert.equal(r.title, 'Office Manager'); assert.equal(r.ai.length, 1)
  const { hunt } = aHunt(), m = matchForm(hunt, r.questions); assert.equal(m[2]!.file, true)
  assert.equal(m[5]!.file, false); assert.match(m[5]!.hint!.say, /^ASK THEM for this file/)
  assert.deepEqual(await readForm({ ...at, id: 'GONE' }, get), { open: false })
})
