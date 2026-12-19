import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openDb } from '../src/db.ts'
import { Hunt } from '../src/hunt.ts'
import { aHunt } from './helpers.ts'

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
test('questions asked before replies had their own kind keep working after the upgrade', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'jh-')), 'hunt.db'), old = openDb(path)
  const before = new Hunt(old), { job } = before.saveJob({ company: 'Acme', role: 'Engineer' }, 'agent')
  before.askApproval(job.id); before.sentUnasked(job.id)
  for (const c of ['kind', 'to_whom', 'draft']) old.exec(`alter table asks drop column ${c}`)
  old.exec('pragma user_version = 1'); old.close()
  const db = openDb(path), hunt = new Hunt(db)
  assert.deepEqual(hunt.openAsks().map(a => a.kind).sort(), ['apply', 'sent_unasked'])
  hunt.answerAsk(hunt.openAsks().find(a => a.kind === 'apply')!.id, 'Apply')
  assert.deepEqual(hunt.approvedNotSent().map(j => j.id), [job.id])
  db.close()
})
