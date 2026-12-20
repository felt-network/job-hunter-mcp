import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openDb } from '../src/db.ts'
import { Hunt, needsOf } from '../src/hunt.ts'
import { callerOf } from './caller.ts'
import { aHunt, anOldFile } from './helpers.ts'

const waiting = () => {
  const { hunt, clock } = aHunt(), { job } = hunt.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  hunt.log({ job_id: job.id, kind: 'applied', text: 'Thank you for applying.', who: 'agent' })
  hunt.log({ job_id: job.id, kind: 'reply', text: 'Are you free Friday?', person: 'Ann Lee, Recruiter <ann@acme.test>', needs_reply: true, who: 'agent' })
  return { hunt, job, later: (iso: string) => { clock.now = iso } }
}

test('a reply goes out in the words the person left it in, and is asked about once', () => {
  const { hunt, job, later } = waiting()
  const ask = hunt.askReply({ job_id: job.id, draft: 'Yes, 2 PM.' })
  assert.equal(ask.question, 'Send this to Ann Lee at Acme?')
  assert.equal(hunt.askReply({ job_id: job.id, draft: 'Yes, 3 PM.' }).id, ask.id)
  assert.equal(hunt.openAsks()[0]!.draft, 'Yes, 3 PM.')
  later('2026-03-04T17:00:00.000Z')
  hunt.answerAsk(ask.id, 'Yes, 4 PM works.')
  assert.deepEqual(hunt.repliesToSend().map(r => [r.job.id, r.to_whom, r.answer]), [[job.id, 'Ann Lee', 'Yes, 4 PM works.']])
  assert.equal(hunt.answers().length, 0)
  assert.throws(() => hunt.askReply({ job_id: job.id, draft: 'Another.' }), /already approved/)
})
test('an approved reply can be taken back until it is sent, and not after', () => {
  const { hunt, job, later } = waiting(), ask = hunt.askReply({ job_id: job.id, draft: 'Yes.' })
  hunt.answerAsk(ask.id, 'Yes.'); hunt.reopenAsk(ask.id)
  assert.equal(hunt.repliesToSend().length, 0); assert.equal(hunt.openAsks().length, 1)
  hunt.answerAsk(ask.id, 'Yes.')
  later('2026-03-04T18:00:00.000Z')
  hunt.log({ job_id: job.id, kind: 'answered', text: 'Sent: Yes.', who: 'agent' })
  assert.equal(hunt.repliesToSend().length, 0); assert.equal(hunt.owedReplies().length, 0)
  assert.throws(() => hunt.reopenAsk(ask.id), /already gone out/)
})
test('a draft is put away when the person answers by themselves or the job ends', () => {
  for (const kind of ['answered', 'rejected'] as const) {
    const { hunt, job, later } = waiting()
    hunt.askReply({ job_id: job.id, draft: 'Yes.' })
    later('2026-03-04T18:00:00.000Z')
    hunt.log({ job_id: job.id, kind, text: 'Done.', who: 'you' })
    assert.equal(hunt.openAsks().length, 0)
  }
})
test('questions, scores and jobs from the first release keep working after the upgrade', () => {
  const at = '2026-01-01T00:00:00.000Z', path = anOldFile(1, (db) => {
    const job = db.prepare(`insert into jobs (company, company_key, role, stage, fit, added_at, last_at) values (?, 'x', 'Engineer', 'saved', ?, ?, ?)`)
    job.run('Acme', 91, at, at); job.run('Beta', 40, at, at); job.run('Gamma', null, at, at)
    const ask = db.prepare('insert into asks (question, why, choices, asked_at) values (?, ?, ?, ?)')
    ask.run('Apply to Acme?', '', '["Apply","Skip"]', at); ask.run('Your agent applied', '', '["That\'s fine","Always ask me first"]', at); ask.run('Notice period?', '', null, at)
    db.exec('insert into ask_jobs values (1, 1)')
  })
  const db = openDb(path), hunt = new Hunt(db)
  assert.deepEqual(hunt.openAsks().map(a => a.kind).sort(), ['apply', 'question', 'sent_unasked'])
  assert.deepEqual(hunt.allJobs().map(j => j.fit), ['strong', 'stretch', null])
  hunt.answerAsk(1, 'Apply')
  assert.deepEqual(hunt.approvedNotSent().map(j => j.company), ['Acme'])
  db.close()
})
test('a nudge is asked for by the person, done once, and dropped if they write first', () => {
  const { hunt, job, later } = waiting(), ids = () => hunt.toNudge().map(n => n.job.id)
  hunt.log({ job_id: job.id, kind: 'answered', text: 'Yes.', who: 'agent' })
  later('2026-03-20T16:00:00.000Z')
  assert.deepEqual(ids(), [])
  hunt.nudge(job.id, true); hunt.nudge(job.id, true)
  assert.deepEqual(hunt.toNudge().map(n => n.person), ['Ann Lee, Recruiter <ann@acme.test>'])
  hunt.nudge(job.id, false); assert.deepEqual(ids(), [])
  hunt.nudge(job.id, true); hunt.askReply({ job_id: job.id, draft: 'Still keen. Any news?' }); assert.equal(hunt.openAsks()[0]!.to_whom, 'Ann Lee'); assert.deepEqual(ids(), [])
  hunt.answerAsk(hunt.openAsks()[0]!.id, 'Still keen. Any news?'); assert.deepEqual(ids(), [])
  later('2026-03-20T17:00:00.000Z'); hunt.log({ job_id: job.id, kind: 'follow_up', text: 'Still keen. Any news?', who: 'agent' })
  assert.deepEqual([ids(), hunt.repliesToSend()], [[], []])
  const never = hunt.saveJob({ company: 'Beta', role: 'Engineer' }, 'agent').job
  assert.throws(() => hunt.nudge(never.id, true), /nobody to nudge/)
})
test('something only the person can do stays until they do it, whatever else is said', () => {
  const { hunt, job, later } = waiting(), open = () => hunt.openTasks().map(t => [t.what, t.due])
  const t = hunt.addTask({ job_id: job.id, what: 'Record the video interview', due: '2026-03-08' })
  assert.deepEqual(open(), [['Record the video interview', '2026-03-09T05:59:00.000Z']])
  assert.equal(hunt.addTask({ job_id: job.id, what: 'Record the video interview', due: '2026-03-08T17:00', minutes: 30 }).id, t.id)
  later('2026-03-05T16:00:00.000Z')
  hunt.log({ job_id: job.id, kind: 'answered', text: 'Will do, thanks.', who: 'agent' })
  assert.deepEqual(open(), [['Record the video interview', '2026-03-08T23:00:00.000Z']])
  hunt.settleTask(t.id, 'done', 'you'); assert.equal(open().length, 0); assert.equal(hunt.jobEvents(job.id).at(-1)!.text, 'Done: Record the video interview')
  hunt.settleTask(t.id, 'open', 'you'); assert.equal(open().length, 1); assert.equal(hunt.jobEvents(job.id).at(-1)!.kind, 'answered')
  hunt.log({ job_id: job.id, kind: 'rejected', text: 'No.', who: 'agent' }); assert.equal(open().length, 0)
  assert.throws(() => hunt.addTask({ job_id: job.id, what: 'Test' }), /nothing is owed/)
})
test('a reply addressed by email shows the name of the person it reaches, when that is known', () => {
  const { hunt, job } = waiting()
  assert.equal(hunt.askReply({ job_id: job.id, draft: 'Yes.', to: 'ann@acme.test' }).to_whom, 'Ann Lee')
  assert.equal(hunt.askReply({ job_id: job.id, draft: 'Yes.', to: 'boss@acme.test' }).to_whom, 'boss@acme.test')
})
test('something only the person can do has notes like an interview does', () => {
  const { hunt, job } = waiting(), t = hunt.addTask({ job_id: job.id, what: 'Record the video interview', due: '2026-03-08' })
  assert.deepEqual(hunt.knowNothing().map(k => [k.job.id, k.starts]), [[job.id, t.due]])
  assert.equal(hunt.noteTask(t.id, ' Look at the lens. ', 'agent').notes, 'Look at the lens.')
  hunt.addTask({ job_id: job.id, what: 'Record the video interview', due: '2026-03-09' })
  assert.equal(hunt.openTasks()[0]!.notes, 'Look at the lens.')
  assert.throws(() => hunt.noteTask(t.id, ' ', 'agent'), /empty/)
})
test('one wrong sentence is put right in every set of notes ahead, and the person\'s own line stays', async () => {
  const { hunt, job } = waiting(), WRONG = 'Ten years at Acme and Bolt.', RIGHT = 'Ten years, the first four at Acme.', job2 = (company: string) => hunt.saveJob({ company, role: 'Engineer' }, 'agent').job.id
  const task = hunt.addTask({ job_id: job.id, what: 'Record the video interview' }).id, own = job2('Own words'), gone = job2('Said no'), near = job2('Near')
  hunt.noteTask(task, `Say:\n- "${WRONG}"\n- Pay?`, 'agent')
  const m = hunt.book({ title: 'Call', starts: '2026-03-10T11:00', minutes: 30, who: 'agent', job_id: job2('Booked'), prep: `- ${WRONG} React too.` })
  hunt.noteJob(own, 'Say hello', 'agent'); hunt.noteJob(own, `Say hello\n${WRONG}`, 'you')
  hunt.noteJob(gone, WRONG, 'agent'); hunt.log({ job_id: gone, kind: 'rejected', text: 'No', who: 'agent' })
  hunt.noteJob(near, '- Ten years, at Acme and Bolt, full stack.', 'agent')
  const book = await callerOf(hunt, 'book'), said = await book({ fix: { wrong: WRONG, right: RIGHT } })
  assert.match(said, /^Put right in 2 places:\n- meeting #\d+, Call\n- task #\d+, Record the video interview, /)
  assert.match(said, /LEFT ALONE[^]*- #\d+ Own words/); assert.match(said, /SOMETHING CLOSE[^]*Near: Ten years, at Acme and Bolt, full stack\./)
  assert.equal(hunt.openTasks().find(t => t.id === task)!.notes, `Say:\n- "${RIGHT}"\n- Pay?`); assert.equal(hunt.meeting(m.id).prep, `- ${RIGHT} React too.`)
  assert.equal(hunt.job(gone).notes, WRONG); assert.match(hunt.job(own).notes!, /Bolt\.$/)
  assert.match(await book({ fix: { wrong: WRONG, right: RIGHT } }), /^Nothing still ahead/)
  assert.throws(() => hunt.fixNotes('Pay?', 'Salary?', 'agent'), /whole sentence/)
})
test('a line about the person is put right in why each open job fits them too', () => {
  const { hunt } = waiting(), OLD = 'the bakery that she runs', NEW = 'the bakery that she ran until May'
  const save = (company: string) => hunt.saveJob({ company, role: 'Baker', fit: 'good', fit_why: `You know ovens from ${OLD}.`, needs: [{ ask: 'Ovens', have: `Two deck ovens and a proofer, at ${OLD}`, must: true }, { ask: 'Cakes', have: null, must: false }] }, 'agent').job.id
  const ids = ['North', 'South'].map(save), gone = save('Gone'); hunt.log({ job_id: gone, kind: 'rejected', text: 'No', who: 'agent' })
  assert.deepEqual(hunt.fixNotes(OLD, NEW, 'agent').fixed, ids.map((id, i) => `why it fits, #${id} ${['North', 'South'][i]}`))
  for (const id of ids) { assert.equal(hunt.job(id).fit_why, `You know ovens from ${NEW}.`); assert.deepEqual(needsOf(hunt.job(id)).map(n => n.have), [`Two deck ovens and a proofer, at ${NEW}`, null]) }
  assert.match(hunt.job(gone).fit_why!, /she runs\.$/)
  assert.deepEqual(hunt.fixNotes('You know the ovens from the bakery she ran until May', 'x', 'agent').close.filter(c => c.line.startsWith('You know')).map(c => c.on), [`why it fits, #${ids[0]} North and 1 more`])
})
test('a saved answer or a resume that says the wrong thing too is named, never changed', async () => {
  const { hunt, job } = waiting(), OLD = 'The bakery is open every day.', book = await callerOf(hunt, 'book'), fix = { fix: { wrong: OLD, right: 'The bakery closed in May.' } }
  hunt.noteJob(job.id, OLD, 'agent')
  assert.doesNotMatch(await book({ fix: { wrong: 'The shop is open every day.', right: 'x' } }), /SAY IT TOO|SAYS IT TOO/)
  hunt.saveAnswer({ question: 'What do you do now?', answer: `I bake. ${OLD}`, said_by: 'you' }); hunt.saveResume(`Ana Ruiz\nBaker, 2019 to now. ${OLD}\nMixed, shaped and baked bread for forty cafes across the valley.`, 'you')
  const said = await book(fix)
  assert.match(said, /SAVED ANSWERS SAY IT TOO[^]*- "What do you do now\?"/); assert.match(said, /RESUME SAYS IT TOO/)
  assert.match(hunt.answers()[0]!.answer, /open every day/); assert.equal(hunt.job(job.id).notes, 'The bakery closed in May.')
})
test('what the person writes in the notes outlives the agent\'s next draft', () => {
  const { hunt, job } = waiting(), t = hunt.addTask({ job_id: job.id, what: 'Record the video interview' })
  hunt.noteTask(t.id, 'They may ask:\n- Why us? Yours to fill in.\n- Pay?', 'agent')
  hunt.noteTask(t.id, 'They may ask:\n- Why us? Ten minutes from home.\n- Pay?', 'you')
  assert.throws(() => hunt.noteTask(t.id, 'They may ask:\n- Pay?', 'agent'), /Ten minutes from home/)
  hunt.noteTask(t.id, 'Why us? Ten minutes from home!\nAnything the agent likes', 'agent')
  hunt.noteTask(t.id, 'Anything the agent likes', 'you')
  assert.equal(hunt.noteTask(t.id, 'Fresh', 'agent').notes, 'Fresh')
  const m = hunt.book({ title: 'Call', starts: '2026-03-10T11:00', minutes: 30, who: 'agent', job_id: job.id, prep: 'Bring a pen' })
  hunt.changeMeeting(m.id, { prep: 'Bring a pen\nAsk about the van', who: 'you' })
  assert.throws(() => hunt.changeMeeting(m.id, { prep: 'Bring a pen', who: 'agent' }), /Ask about the van/)
  assert.equal(hunt.changeMeeting(m.id, { link: 'https://x.test', who: 'agent' }).prep, 'Bring a pen\nAsk about the van')
})
test('a question answered somewhere else since it was asked says so', () => {
  const { hunt, later } = waiting(), a = hunt.ask({ question: 'Do you have a valid Arizona driver\'s license with a clean record, and OSHA 10?', why: 'Two postings ask.' }), said = () => hunt.saidSince(a).map(x => x.question)
  hunt.saveAnswer({ question: 'Full name', answer: 'Luis', said_by: 'you' })
  later('2026-03-06T18:00:00.000Z')
  hunt.saveAnswer({ question: 'Valid driver\'s license, good record, age 25+', answer: 'Arizona, since 2012', said_by: 'you' })
  hunt.saveAnswer({ question: 'OSHA 10', answer: 'No', said_by: 'you' })
  hunt.saveAnswer({ question: 'Have you worked on chillers?', answer: 'Once', said_by: 'you' })
  assert.deepEqual(said().sort(), ['OSHA 10', 'Valid driver\'s license, good record, age 25+'])
})
test('someone whose agent can\'t send sends replies themselves, and an approved one comes back to them', () => {
  const { hunt, job } = waiting(), ask = hunt.askReply({ job_id: job.id, draft: 'Friday works.' })
  hunt.answerAsk(ask.id, 'Friday at 2 works.')
  assert.equal(hunt.openAsks().length, 0)
  hunt.setRules({ agent_replies: 'never' })
  assert.deepEqual(hunt.openAsks().map(a => a.draft), ['Friday at 2 works.'])
  assert.equal(hunt.repliesToSend().length, 0)
  hunt.sentIt(ask.id, 'Friday at 3 works.')
  assert.deepEqual([hunt.openAsks().length, hunt.repliesToSend().length, hunt.owedReplies().length], [0, 0, 0])
  assert.equal(hunt.jobEvents(job.id).at(-1)!.text, 'You wrote: Friday at 3 works.')
  assert.throws(() => hunt.sentIt(ask.id, 'Again'), /already settled/)
})
test('talking to them, or saying nothing is owed, stops the waiting, and taking it back brings it back', () => {
  for (const e of [{ kind: 'interviewed', text: 'You talked for half an hour.' }, { kind: 'note', text: 'No answer needed.', needs_reply: false }] as const) {
    const { hunt, job, later } = waiting()
    hunt.askReply({ job_id: job.id, draft: 'Hi' })
    later('2026-03-06T18:00:00.000Z')
    const { event } = hunt.log({ job_id: job.id, who: 'agent', ...e })
    assert.deepEqual([hunt.owedReplies().length, hunt.openAsks().length], [0, 0])
    hunt.takeBack(event, 'you')
    assert.equal(hunt.owedReplies().length, 1)
  }
  const { hunt, job } = waiting()
  hunt.log({ job_id: job.id, who: 'agent', kind: 'note', text: 'They are on holiday.' })
  assert.equal(hunt.owedReplies().length, 1)
})
test('notes written before anything is booked go onto the meeting, and come back when it falls through', () => {
  const { hunt, clock } = aHunt(), { job } = hunt.saveJob({ company: 'Acme', role: 'Nurse' }, 'agent')
  hunt.noteJob(job.id, 'They will likely ask:\n- Night shifts', 'agent')
  hunt.noteJob(job.id, 'They will likely ask:\n- Night shifts\nAsk about parking', 'you')
  assert.throws(() => hunt.noteJob(job.id, 'They will likely ask:\n- Day shifts', 'agent'), /Ask about parking/)
  const book = (starts: string) => hunt.book({ title: 'Acme, call', starts, minutes: 30, who: 'agent', job_id: job.id })
  const first = book('2026-03-10T11:00')
  assert.match(first.prep ?? '', /Night shifts\nAsk about parking/)
  assert.equal(hunt.job(job.id).notes, null)
  assert.throws(() => hunt.changeMeeting(first.id, { prep: 'Short', who: 'agent' }), /Ask about parking/)
  hunt.cancelMeeting(first.id, 'They had to move it', 'agent')
  assert.match(hunt.job(job.id).notes ?? '', /parking/)
  const second = book('2026-03-11T11:00')
  assert.match(second.prep ?? '', /parking/)
  clock.now = '2026-03-12T18:00:00.000Z'
  hunt.finishMeeting(second.id, 'missed', 'Ill that day', 'you')
  assert.match(hunt.job(job.id).notes ?? '', /parking/)
})

test('a place that has interviewed them and is deciding comes up for notes, until there are some or the next round is booked', async () => {
  const { hunt, clock } = aHunt(), today = await callerOf(hunt, 'today'), at = (company: string) => hunt.saveJob({ company, role: 'Dispatcher' }, 'agent').job.id, acme = at('Acme'), bolt = at('Bolt'), said = async () => /WAITING TO HEAR[^\n]*\n((?:- .*\n?)+)/.exec(await today({}))?.[1]?.trim() ?? null
  hunt.log({ job_id: bolt, kind: 'applied', text: 'Thank you for applying.', who: 'agent' }); hunt.log({ job_id: acme, kind: 'applied', text: 'Thank you for applying.', who: 'agent' })
  assert.equal(await said(), null)
  hunt.log({ job_id: acme, kind: 'interviewed', text: 'Half an hour with Dana', who: 'agent' })
  assert.equal(await said(), `- #${acme} Acme, Dispatcher`)
  const book = await callerOf(hunt, 'book')
  await book({ job_id: acme, prep: 'They will likely ask:\n- Why dispatch?' })
  assert.equal(await said(), null)
  hunt.log({ job_id: bolt, kind: 'interviewed', text: 'A call', who: 'agent' }); assert.equal(await said(), `- #${bolt} Bolt, Dispatcher`)
  hunt.book({ title: 'Bolt, second round', starts: '2026-03-09T11:00', minutes: 30, who: 'agent', job_id: bolt }); assert.equal(await said(), null)
  const cole = at('Cole'); for (const [kind, text] of [['applied', 'Thank you for applying.'], ['interviewed', 'A call']] as const) hunt.log({ job_id: cole, kind, text, who: 'agent' })
  assert.equal(await said(), `- #${cole} Cole, Dispatcher`)
  hunt.log({ job_id: cole, kind: 'rejected', text: 'We went another way.', who: 'agent' }); assert.equal(await said(), null)
  clock.now = '2026-05-01T16:00:00.000Z'
  assert.equal(await said(), null, 'a month of silence is not deciding')
})
