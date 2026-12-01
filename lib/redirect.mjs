// Terminal-controller redirect: mark browser-terminal allocations, rewrite their spawn to wsl.exe.
import { AsyncLocalStorage } from 'node:async_hooks'
import { parseWslUnc, resolveUser, wslArgv } from './wsl-target.mjs'

/** Set only for the `TerminalController.spawn` call that is allocating a browser terminal. */
const MARKER = new AsyncLocalStorage()
const WRAPPED = Symbol.for('dsh-wsl-terminal.wrapped')
const WSL_LAUNCHER = /^wsl(?:\.exe)?$/iu

function basename(value) {
  const text = String(value ?? '')
  return text.slice(Math.max(text.lastIndexOf('\\'), text.lastIndexOf('/')) + 1)
}

/**
 * Replace `owner[key]` with `wrap(original)`; the returned disposer restores it once.
 * @param {object} owner
 * @param {string} key
 * @param {(original: Function) => Function} wrap
 * @returns {() => void}
 */
export function patchMethod(owner, key, wrap) {
  const original = owner?.[key]
  if (typeof original !== 'function' || original[WRAPPED] === true) return () => {}
  const replacement = wrap(original)
  replacement[WRAPPED] = true
  owner[key] = replacement
  return () => {
    if (owner[key] === replacement) owner[key] = original
  }
}

/**
 * Patch the browser terminal controller and its subprocess provider so a WSL workspace's
 * terminal starts the distribution's shell. Inert (with one warning) when a hook is missing.
 * @param {{ controllerProto: object, subprocessProto: object, wslExe: string, users: Record<string, unknown>, logger?: { warn?: (message: string) => void } }} options
 * @returns {() => void}
 */
export function installTerminalRedirect(options) {
  const { controllerProto, subprocessProto, wslExe, users, logger } = options ?? {}
  const missing = []
  if (typeof controllerProto?.spawn !== 'function') missing.push('terminalController.spawn')
  if (typeof subprocessProto?.spawnTerminal !== 'function') missing.push('subprocess.spawnTerminal')
  if (missing.length > 0) {
    logger?.warn?.(`dsh-wsl-terminal: ${missing.join(', ')} not found — sidebar terminals stay on the Windows shell`)
    return () => {}
  }

  const restoreSpawn = patchMethod(controllerProto, 'spawn', (original) => async function (...args) {
    const marker = {}
    const terminal = await MARKER.run(marker, () => original.apply(this, args))
    if (marker.distro !== undefined && terminal !== null && typeof terminal === 'object' && terminal.info !== undefined) {
      try {
        terminal.info.title = `WSL · ${marker.distro}`
      } catch {
        // Cosmetic only; a frozen info object must not fail the allocation.
      }
    }
    return terminal
  })

  const restoreSpawnTerminal = patchMethod(subprocessProto, 'spawnTerminal', (original) => function (spec, ...rest) {
    const marker = MARKER.getStore()
    if (marker === undefined) return original.call(this, spec, ...rest)
    const unc = parseWslUnc(spec?.cwd)
    if (unc === undefined) return original.call(this, spec, ...rest)
    if (WSL_LAUNCHER.test(basename(spec?.argv?.[0]))) return original.call(this, spec, ...rest)
    const target = { ...unc, user: resolveUser(users, spec.cwd) }
    marker.distro = unc.distro
    return original.call(this, {
      ...spec,
      argv: wslArgv(target, wslExe),
      cwd: process.env.SystemRoot ?? 'C:\\Windows',
    }, ...rest)
  })

  return () => {
    restoreSpawnTerminal()
    restoreSpawn()
  }
}
