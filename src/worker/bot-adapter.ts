import { realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { isRecord } from '../core/json.ts'
import { parseRemotes, pickRemoteAddress } from '../core/remote.ts'
import type { CommandRunner } from '../core/ticket.ts'
import { readBinding, readSmallJson } from './bot-profile.ts'
import { createBotRouter } from './bot-router.ts'
import { BotError, validId } from './bot-target.ts'
import type { OrcaWorkerApi } from './orca-types.ts'

export async function verifyCheckout(run: CommandRunner, path: string, expected: string | null) {
  try {
    if (realpathSync(path) !== path || !statSync(path).isDirectory()) throw new BotError('setup')
    const options = { cwd: path, timeoutMs: 3000 }
    const root = await run('git', ['rev-parse', '--show-toplevel'], options)
    if (root.stdout.trimEnd() !== path) throw new BotError('identity')
    const output = await run('git', ['remote', '-v'], options)
    const address = pickRemoteAddress(parseRemotes(output.stdout))
    if (address ? address.host + '/' + address.path !== expected : expected !== null || output.stdout.trim()) {
      throw new BotError('remote')
    }
    return address ?? null
  } catch (error) {
    throw error instanceof BotError ? error : new BotError('setup')
  }
}

export function createBotAdapter(orca: OrcaWorkerApi, run: CommandRunner) {
  return createBotRouter({
    call: method => orca.host.call(method),
    storage: {
      async get(key) {
        const raw = await orca.host.call('storage.get', { key })
        return isRecord(raw) ? raw.value : undefined
      },
      async set(key, value) { await orca.host.call('storage.set', { key, value }) },
    },
    async binding(id, path) {
      const root = process.env.ORCA_USER_DATA_PATH
      // Orca stores standard Homes in ~/.orca/bots and custom Homes under userData.
      if (dirname(path) !== join(homedir(), '.orca', 'bots') &&
          (!root || dirname(path) !== join(root, 'bots'))) return undefined
      const response = await orca.host.call('settings.get')
      if (!isRecord(response) || !isRecord(response.settings)) throw new BotError('profile')
      if (response.settings.botProjects === false) throw new BotError('disabled')
      if (!root || !validId(id)) throw new BotError('profile')
      const marker = readSmallJson(join(path, 'bot.json'))
      if (!isRecord(marker) || !validId(marker.id)) throw new BotError('identity')
      return readBinding(root, id, marker.id, basename(path))
    },
    async setups(project) {
      try {
        const cli = process.env.ORCA_CLI_COMMAND
        if (!cli || !isAbsolute(cli)) throw new BotError('setup')
        const output = await run(cli, ['project', 'setups', '--environment', 'local', '--host',
          'local', '--project', project, '--json'], { timeoutMs: 4000 })
        const raw = JSON.parse(output.stdout)
        if (raw.ok !== true || raw.result.truncated || !Array.isArray(raw.result.setups) ||
            !raw.result.setups.every(isRecord)) throw new BotError('setup')
        return raw.result.setups
      } catch {
        throw new BotError('setup')
      }
    },
    stamp(path) {
      const stat = statSync(join(path, '.git', 'config'), { throwIfNoEntry: false })
      return stat ? [stat.ino, stat.ctimeMs, stat.size].join('/') : 'missing'
    },
    verify: (path, remote) => verifyCheckout(run, path, remote),
  })
}
