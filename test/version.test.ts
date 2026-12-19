import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { VERSION } from '../src/tools.ts'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { homeDir } from '../src/db.ts'

test('the version it says is the version it is', () => {
  assert.equal(VERSION, (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version)
})

test('a data folder the host never filled in is no folder: the usual one is used', () => {
  const was = process.env.JOB_HUNTER_HOME
  try {
    process.env.JOB_HUNTER_HOME = '${user_config.data_folder}'
    assert.equal(homeDir(), join(homedir(), '.job-hunter'))
    process.env.JOB_HUNTER_HOME = '/data/hunt'
    assert.equal(homeDir(), '/data/hunt')
  }
  finally { if (was === undefined) delete process.env.JOB_HUNTER_HOME; else process.env.JOB_HUNTER_HOME = was }
})
