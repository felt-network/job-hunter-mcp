import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mailInstead } from '../src/text.ts'
import { callerOf } from './caller.ts'
import { aHunt, answerWith, ASHBY } from './helpers.ts'

test('a line asking for the application by email is found, with the sentence that says to skip the form', () => {
  assert.deepEqual(mailInstead('LOCATION\n\nRemote\n\nHOW TO APPLY\n\nImportant: Email us at eng@acme.com with your application. Do not bother with the form below (it can\'t be turned off). You MUST include your current location.'),
    ['Important: Email us at eng@acme.com with your application. Do not bother with the form below (it can\'t be turned off).'])
  for (const l of ['Email recruiting@acme.com with the following information:', 'Send your resume and portfolio to sam@acme.ai.', 'Please send your resume and GitHub to amy@acme.net and/or apply here.', 'In addition to this application, please send a short note on a product you shipped to careers@acme.io.', 'Send a short introduction + your resume, LinkedIn or GitHub to careers@acme.com with "Open Role" in the subject.'])
    assert.deepEqual(mailInstead(l), [l])
})
test('an address for help, questions, fraud reports, agencies or privacy is not a way to apply', () => {
  for (const l of ['If you need an accommodation to apply, email hr@acme.com.', 'If you have questions about your application, email jobs@acme.com.', 'Report a suspicious job offer: forward the email to security@acme.com.', 'Agencies: send resumes to vendors@acme.com only after a signed agreement.', 'Please do not send resumes to careers@acme.com.', 'Candidates who need assistance with the application may send a note to hr@acme.com.', 'We only send email from addresses at acme.com.', 'To delete your application, send a note to privacy@acme.com.'])
    assert.deepEqual(mailInstead(l), [], l)
})
test('the check before applying says the posting wants an email, before the form\'s questions', async () => {
  const check = async (descriptionHtml: string) => {
    const on = aHunt(), say = await callerOf(on.hunt, 'check_before_applying', answerWith({ 'non-user-graphql': { data: { jobPosting: { title: 'Product Engineer II', descriptionHtml, applicationForm: { sections: [] } } } }, 'posting-api/job-board/acme': { jobs: [] } }))
    return say({ company: 'Acme', role: 'Product Engineer II', url: ASHBY })
  }
  const told = await check('<p>Email us at eng@acme.com with your application. Do not bother with the form below.</p>')
  assert.match(told, /THEY ASK FOR THIS BY EMAIL: "Email us at eng@acme\.com with your application\. Do not bother with the form below\."[\s\S]*The form asks 0 questions/)
  assert.doesNotMatch(await check('<p>If you need an accommodation, email hr@acme.com.</p>'), /BY EMAIL/)
})
