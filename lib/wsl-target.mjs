// WSL target resolution: UNC parsing, workspace user lookup, wsl.exe argv.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** `\\wsl.localhost\<distro>[\<path>]`, the legacy `\\wsl$\` form, and the `\\?\` prefix. */
const UNC_RE = /^(?:\\\\\?\\)?\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)(?:\\(.*))?$/u

/** Usernames safe as one `wsl.exe -u` value; the workspace relay accepts the same shape. */
const USERNAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/u

/**
 * Split a WSL UNC path into its distribution and Linux path.
 * @param {string} cwd
 * @returns {{ distro: string, linuxPath: string } | undefined}
 */
export function parseWslUnc(cwd) {
  if (typeof cwd !== 'string') return undefined
  const match = UNC_RE.exec(cwd)
  if (match === null) return undefined
  const distro = match[1] ?? ''
  if (distro === '') return undefined
  const rest = (match[2] ?? '').replace(/\\/gu, '/')
  return { distro, linuxPath: `/${rest}`.replace(/\/+$/u, '') || '/' }
}

/** Case-insensitive, slash-insensitive, `wsl$`-folded form used to compare workspace paths. */
function normalizeUncPath(value) {
  if (typeof value !== 'string') return undefined
  const slashed = value.replace(/\//gu, '\\')
  const folded = slashed.replace(/^\\\\wsl\$/iu, '\\\\wsl.localhost')
  const trimmed = folded.replace(/\\+$/u, '')
  return trimmed === '' ? undefined : trimmed.toLowerCase()
}

/**
 * The username stored for the workspace containing `uncPath`, longest prefix first.
 * @param {Record<string, unknown>} users
 * @param {string} uncPath
 * @returns {string | undefined}
 */
export function resolveUser(users, uncPath) {
  const path = normalizeUncPath(uncPath)
  if (path === undefined || users === null || typeof users !== 'object') return undefined
  let username
  let bestKey
  for (const [key, value] of Object.entries(users)) {
    const candidate = normalizeUncPath(key)
    if (candidate === undefined) continue
    if (path !== candidate && !path.startsWith(`${candidate}\\`)) continue
    if (bestKey !== undefined && candidate.length <= bestKey.length) continue
    const stored = value !== null && typeof value === 'object' ? value.username : undefined
    if (typeof stored !== 'string') continue
    const trimmed = stored.trim()
    if (!USERNAME_RE.test(trimmed)) continue
    username = trimmed
    bestKey = candidate
  }
  return username
}

/**
 * The argv that opens the distribution's login shell at the workspace path.
 * @param {{ distro: string, linuxPath: string, user?: string }} target
 * @param {string} wslExe
 * @returns {string[]}
 */
export function wslArgv(target, wslExe) {
  const argv = [wslExe, '-d', target.distro]
  if (typeof target.user === 'string' && target.user !== '') argv.push('-u', target.user)
  argv.push('--cd', target.linuxPath, '-e', 'bash', '-l')
  return argv
}

/**
 * Read `<homeDir>/wsl-workspaces.json`; anything unreadable or misshapen is an empty map.
 * @param {string} homeDir
 * @returns {Record<string, unknown>}
 */
export function readWorkspaceUsers(homeDir) {
  try {
    const parsed = JSON.parse(readFileSync(join(homeDir, 'wsl-workspaces.json'), 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed
  } catch {
    return {}
  }
}
