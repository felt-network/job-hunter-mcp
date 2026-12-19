import assert from 'node:assert/strict'
import { test } from 'node:test'
import { notOnResume } from '../src/named.ts'

const ask = (...lines: string[]) => `About us\nWe build things.\n\nRequirements\n${lines.map(l => `- ${l}`).join('\n')}`

test('names what they ask for that the resume never mentions', () => {
  const resume = 'Built products in React, TypeScript, Ruby on Rails and Postgres on AWS.'
  assert.deepEqual(notOnResume(resume, ask('5+ years of experience', 'Strong proficiency in C# .NET', 'React and TypeScript')), ['C#', '.NET'])
  assert.deepEqual(notOnResume(resume, ask('5+ years of experience', 'A backend language such as Kotlin, Java, or TypeScript')), [])
  assert.deepEqual(notOnResume(resume, ask('5+ years of experience', 'One of Go, Java or Scala')), ['one of Java, Go, Scala'])
  assert.deepEqual(notOnResume(resume, ask('5+ years of experience', 'Kubernetes is a plus', 'We go to work on JavaScript')), ['JavaScript'])
})

test('licenses and programs outside tech', () => {
  const resume = 'Registered Nurse, 8 years in intensive care. BLS and ACLS current.'
  assert.deepEqual(notOnResume(resume, ask('2+ years of experience', 'Active RN license', 'BLS and ACLS')), [])
  assert.deepEqual(notOnResume('Warehouse lead. Forklift operator for six years.', ask('2+ years of experience', 'Class A CDL', 'Forklift license')), ['a CDL'])
  assert.deepEqual(notOnResume('Office manager', ask('2+ years of experience', 'QuickBooks', 'We excel at service')), ['QuickBooks'])
})
