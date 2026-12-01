import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseWslUnc, resolveUser, wslArgv, readWorkspaceUsers,
} from '../lib/wsl-target.mjs'

/** A temp directory holding one wsl-workspaces.json with the given text. */
function fixtureDirWith(text) {
  const dir = mkdtempSync(join(tmpdir(), 'wsl-target-'))
  writeFileSync(join(dir, 'wsl-workspaces.json'), text)
  return dir
}

test('parses a wsl.localhost UNC path', () => {
  assert.deepEqual(parseWslUnc('\\\\wsl.localhost\\Ubuntu-22.04\\home\\ljyu\\proj'),
    { distro: 'Ubuntu-22.04', linuxPath: '/home/ljyu/proj' })
})

test('parses the legacy wsl$ form', () => {
  assert.deepEqual(parseWslUnc('\\\\wsl$\\Ubuntu\\home\\ljyu'),
    { distro: 'Ubuntu', linuxPath: '/home/ljyu' })
})

test('rejects Windows drive and ordinary UNC paths', () => {
  assert.equal(parseWslUnc('C:\\proj'), undefined)
  assert.equal(parseWslUnc('\\\\server\\share\\dir'), undefined)
})

test('returns undefined for a UNC without a distro', () => {
  assert.equal(parseWslUnc('\\\\wsl.localhost'), undefined)
  assert.equal(parseWslUnc('\\\\wsl.localhost\\'), undefined)
})

test('finds the user by longest prefix', () => {
  const users = { '\\\\wsl.localhost\\Ubuntu-22.04\\home\\ljyu': { username: 'ljyu' } }
  assert.equal(resolveUser(users, '\\\\wsl.localhost\\Ubuntu-22.04\\home\\ljyu\\proj'), 'ljyu')
  assert.equal(resolveUser(users, '\\\\wsl.localhost\\Ubuntu-22.04\\home\\other'), undefined)
})

test('ignores malformed registry values', () => {
  assert.equal(resolveUser({ '\\\\wsl.localhost\\Ubuntu': 'oops' }, '\\\\wsl.localhost\\Ubuntu\\home'), undefined)
  assert.equal(resolveUser({ '\\\\wsl.localhost\\Ubuntu': { username: '' } }, '\\\\wsl.localhost\\Ubuntu\\home'), undefined)
  assert.equal(resolveUser({ '\\\\wsl.localhost\\Ubuntu': { username: 42 } }, '\\\\wsl.localhost\\Ubuntu\\home'), undefined)
})

test('accepts only well-formed usernames', () => {
  const key = '\\\\wsl.localhost\\Ubuntu'
  const withUser = (name) => resolveUser({ [key]: { username: name } }, '\\\\wsl.localhost\\Ubuntu\\home')
  assert.equal(withUser('ljyu'), 'ljyu')
  assert.equal(withUser('user.name-x'), 'user.name-x')
  assert.equal(withUser('_svc'), '_svc')
  assert.equal(withUser('-u'), undefined)
  assert.equal(withUser('a b'), undefined)
  assert.equal(withUser('root\n--cd'), undefined)
  assert.equal(withUser('x'.repeat(65)), undefined)
})

test('builds argv with and without a user', () => {
  assert.deepEqual(wslArgv({ distro: 'Ubuntu Preview', linuxPath: '/home/a', user: 'u1' }, 'C:\\W\\wsl.exe'),
    ['C:\\W\\wsl.exe', '-d', 'Ubuntu Preview', '-u', 'u1', '--cd', '/home/a', '-e', 'bash', '-l'])
  assert.deepEqual(wslArgv({ distro: 'Ubuntu-22.04', linuxPath: '/home/a' }, 'wsl.exe'),
    ['wsl.exe', '-d', 'Ubuntu-22.04', '--cd', '/home/a', '-e', 'bash', '-l'])
})

test('treats a missing or corrupt registry as empty', () => {
  assert.deepEqual(readWorkspaceUsers('C:\\no-such-dir-wsl-target'), {})
  assert.deepEqual(readWorkspaceUsers(fixtureDirWith('{"broken":')), {})
  assert.deepEqual(readWorkspaceUsers(fixtureDirWith('[]')), {})
})
