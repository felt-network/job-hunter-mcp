import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { homeAt } from '../src/db.ts'

test('a folder the app left as ${HOME} is the one the hunt is already in', () => {
  assert.equal(resolve(homeAt('${HOME}/.job-hunter')), join(homedir(), '.job-hunter'))
  assert.equal(resolve(homeAt('${HOME}/jobs/mine')), join(homedir(), 'jobs', 'mine'))
})

test('a folder someone chose is used as it is', () => {
  assert.equal(homeAt('/data/hunt'), '/data/hunt')
})

test('a setting the app never filled in stops it, so no empty hunt is opened', () => {
  assert.throws(() => homeAt('${user_config.data_folder}'), /Choose a folder/)
})
