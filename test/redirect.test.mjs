import test from 'node:test'
import assert from 'node:assert/strict'
import { installTerminalRedirect } from '../lib/redirect.mjs'

const WSL = 'C:\\Windows\\System32\\wsl.exe'
const UNC = '\\\\wsl.localhost\\Ubuntu-22.04\\home\\ljyu\\proj'
const SYSTEM_ROOT = process.env.SystemRoot ?? 'C:\\Windows'

class FakeSubprocess {
  constructor() { this.calls = [] }
  spawnTerminal(spec) {
    this.calls.push(spec)
    return { info: { title: 'pwsh', cwd: spec.cwd } }
  }
}

class FakeController {
  constructor(subprocess, spec) { this.subprocess = subprocess; this.spec = spec }
  async spawn() { return this.subprocess.spawnTerminal(this.spec) }
}

function install(overrides = {}) {
  const subprocess = new FakeSubprocess()
  const logger = { warns: [], warn(message) { this.warns.push(message) } }
  const restore = installTerminalRedirect({
    controllerProto: FakeController.prototype,
    subprocessProto: FakeSubprocess.prototype,
    wslExe: WSL,
    users: {},
    logger,
    ...overrides,
  })
  return { subprocess, logger, restore }
}

test('rewrites a marked UNC spawn to wsl.exe', async () => {
  const { subprocess, restore } = install()
  const spec = { argv: ['pwsh.exe'], cwd: UNC, cols: 120, rows: 30 }
  try {
    const terminal = await new FakeController(subprocess, spec).spawn()
    assert.deepEqual(subprocess.calls[0].argv,
      [WSL, '-d', 'Ubuntu-22.04', '--cd', '/home/ljyu/proj', '-e', 'bash', '-l'])
    assert.equal(subprocess.calls[0].cwd, SYSTEM_ROOT)
    assert.equal(subprocess.calls[0].cols, 120)
    assert.equal(subprocess.calls[0].rows, 30)
    assert.equal(terminal.info.title, 'WSL · Ubuntu-22.04')
  } finally {
    restore()
  }
})

test('leaves an unmarked spawn untouched', () => {
  const { subprocess, restore } = install()
  const spec = { argv: ['node.exe', 'wsl-relay.js'], cwd: UNC, cols: 120, rows: 30 }
  try {
    subprocess.spawnTerminal(spec)
    assert.equal(subprocess.calls[0], spec)
    assert.equal(subprocess.calls[0].argv[0], 'node.exe')
    assert.equal(subprocess.calls[0].cwd, UNC)
  } finally {
    restore()
  }
})

test('leaves Windows-drive cwd untouched', async () => {
  const { subprocess, restore } = install()
  const spec = { argv: ['pwsh.exe'], cwd: 'C:\\proj', cols: 120, rows: 30 }
  try {
    await new FakeController(subprocess, spec).spawn()
    assert.equal(subprocess.calls[0], spec)
  } finally {
    restore()
  }
})

test('skips an argv that is already wsl.exe', async () => {
  const { subprocess, restore } = install()
  const spec = { argv: [WSL, '-d', 'Other'], cwd: UNC, cols: 120, rows: 30 }
  try {
    await new FakeController(subprocess, spec).spawn()
    assert.equal(subprocess.calls[0], spec)
  } finally {
    restore()
  }
})

test('restores both methods on dispose', () => {
  const savedSpawn = FakeController.prototype.spawn
  const savedSpawnTerminal = FakeSubprocess.prototype.spawnTerminal
  const { restore } = install()
  assert.notEqual(FakeController.prototype.spawn, savedSpawn)
  assert.notEqual(FakeSubprocess.prototype.spawnTerminal, savedSpawnTerminal)
  restore()
  assert.equal(FakeController.prototype.spawn, savedSpawn)
  assert.equal(FakeSubprocess.prototype.spawnTerminal, savedSpawnTerminal)
})

test('stays inert and warns when a hook is missing', () => {
  const { logger, restore } = install({ controllerProto: {} })
  try {
    assert.equal(typeof restore, 'function')
    assert.equal(logger.warns.length, 1)
    assert.match(logger.warns[0], /terminalController\.spawn/u)
  } finally {
    restore()
  }
})

test('does not wrap twice', () => {
  const first = install()
  const wrappedSpawn = FakeController.prototype.spawn
  const wrappedSpawnTerminal = FakeSubprocess.prototype.spawnTerminal
  const second = install()
  try {
    assert.equal(FakeController.prototype.spawn, wrappedSpawn)
    assert.equal(FakeSubprocess.prototype.spawnTerminal, wrappedSpawnTerminal)
  } finally {
    second.restore()
    first.restore()
  }
})
