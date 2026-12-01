import { homedir } from 'node:os'
import { join } from 'node:path'
import { installTerminalRedirect } from './lib/redirect.mjs'
import { readWorkspaceUsers } from './lib/wsl-target.mjs'

/**
 * Point browser terminals opened in a WSL workspace at the distribution's shell.
 * Inert on non-Windows hosts and whenever a hook the patch relies on is missing.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  if (process.platform !== 'win32') return
  const wslExe = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'wsl.exe')
  const users = readWorkspaceUsers(process.env.DSH_HOME ?? join(homedir(), '.dsh'))
  ctx.inject(['terminalController', 'subprocess'], (inner) => {
    inner.effect(() => installTerminalRedirect({
      controllerProto: Object.getPrototypeOf(inner.terminalController),
      subprocessProto: Object.getPrototypeOf(inner.subprocess),
      wslExe,
      users,
      logger: inner.logger,
    }), 'dsh-wsl-terminal: WSL sidebar terminals')
  })
}
