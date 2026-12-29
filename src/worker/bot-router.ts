import { createHash, randomUUID } from 'node:crypto'
import type { RepositoryAddress } from '../core/remote.ts'
import { isRecord } from '../core/json.ts'
import { BOT_PREFIX, type BotPanel } from '../protocol/bot.ts'
import type { Binding } from './bot-profile.ts'
import { BotError, resolveMembers, type Setup } from './bot-target.ts'
import type { OrcaHostCall, OrcaWorkerStorage } from './orca-types.ts'

interface Dependencies {
  call: OrcaHostCall
  binding(id: string, path: string): Promise<Binding | undefined>
  setups(project: string): Promise<Setup[]>
  verify(path: string, remote: string | null): Promise<RepositoryAddress | null>
  stamp?(path: string): string
  storage?: OrcaWorkerStorage | undefined
}

function hash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function catalog(raw: unknown, field: string) {
  if (!isRecord(raw) || raw.truncated !== false || !Array.isArray(raw[field]) ||
      !raw[field].every(isRecord)) throw new BotError('catalog')
  return raw[field] as Record<string, unknown>[]
}

export interface Route {
  token: string
  key: string
  path: string | null
  repoId: string | null
  address: RepositoryAddress | null
  panel: BotPanel
}
export type BotRouter = ReturnType<typeof createBotRouter>

export function createBotRouter(deps: Dependencies) {
  let active: Route | undefined
  let epoch = 0
  let pending = Promise.resolve()
  const preferences = new Map<string, string>()
  let verified: { fingerprint: string; choices: Choice[]; multiple: boolean } | undefined
  type Choice = { id: string; name: string; path: string; repoId: string; address: RepositoryAddress | null; stamp?: string | undefined }

  async function inspect(force: boolean, choice?: string): Promise<Omit<Route, 'token'> | undefined> {
    const context = await deps.call('workspace.readContext').catch(() => {
      if (active) throw new BotError('catalog')
      return undefined
    })
    const id = isRecord(context) ? context.workspaceId : undefined
    if (typeof id !== 'string' || !id.startsWith('folder:')) return undefined
    const workspaces = catalog(await deps.call('workspace.list'), 'workspaces')
    const matches = workspaces.filter(w => w.id === id)
    const home = matches[0]
    if (!home || matches.length !== 1 || home.kind !== 'folder' || typeof home.path !== 'string' ||
        home.projectId !== null) throw new BotError('identity')
    if (home.hostId !== null && home.hostId !== 'local') throw new BotError('host')
    const binding = await deps.binding(id.slice(7), home.path)
    if (!binding) return undefined
    const { profile, bot, project } = binding
    const fingerprint = hash([id, home.path, binding])
    if (!project) {
      verified = undefined
      return { key: fingerprint, path: home.path, repoId: null, address: null,
        panel: { state: 'unbound', choices: [], selected: null } }
    }
    const projects = catalog(await deps.call('project.list'), 'projects')
    const validate = (repoId: string, path: string) => {
      const repos = projects.filter(p => p.id === repoId)
      const repo = repos[0]
      const trees = workspaces.filter(w => w.projectId === repoId && w.path === path)
      if (repos.length !== 1 || !repo || repo.path !== path || repo.kind !== 'git' ||
          repo.hostId !== 'local' || trees.length !== 1 || trees[0]?.kind !== 'worktree' ||
          trees[0]?.hostId !== 'local') throw new BotError('catalog')
      return typeof repo.name === 'string' && repo.name ? repo.name : 'Git'
    }
    const preference = 'bot-' + hash([profile, bot, project.id])
    const membership = hash([preference, project])
    let saved = preferences.get(preference)
    if (saved === undefined) {
      const stored = await deps.storage?.get(preference).catch(() => undefined)
      saved = typeof stored === 'string' ? stored : ''
      preferences.set(preference, saved)
    }
    let choices: Choice[]
    let multiple: boolean
    if (!force && verified?.fingerprint === fingerprint &&
        verified.choices.every(c => deps.stamp?.(c.path) === c.stamp)) {
      choices = verified.choices
      multiple = verified.multiple
      for (const c of choices) validate(c.repoId, c.path)
    } else {
      const setups = await deps.setups(project.id)
      const projected = binding.setups.filter(s => s.host === 'local')
      if (projected.length !== setups.length || projected.some(s => !setups.some(row =>
        row.repoId === s.repoId && row.path === s.path && row.setupState === s.state &&
        (row.memberId ?? null) === s.member))) throw new BotError('setup')
      const result = resolveMembers(project, setups)
      multiple = result.multiple
      choices = []
      for (const { repoId, path, remote } of result.candidates) {
        const name = validate(repoId, path)
        const address = await deps.verify(path, remote)
        const key = hash([membership, repoId, path, remote])
        choices.push({ id: key, repoId, name, path, address, stamp: deps.stamp?.(path) })
      }
      const latest = await deps.call('workspace.readContext')
      if (!isRecord(latest) || latest.workspaceId !== id ||
          hash([id, home.path, await deps.binding(id.slice(7), home.path)]) !== fingerprint) {
        throw new BotError('identity')
      }
      verified = { fingerprint, choices, multiple }
    }
    if (choice && !choices.some(c => c.id === choice)) throw new BotError('identity')
    const selected = multiple ? choices.find(c => c.id === (choice ?? saved)) : choices[0]
    const next = multiple && selected ? selected.id : ''
    if (saved !== next) {
      preferences.set(preference, next)
      await deps.storage?.set(preference, next).catch(() => undefined)
    }
    return { key: hash([fingerprint, selected?.id]), path: selected?.path ?? null,
      repoId: selected?.repoId ?? null, address: selected?.address ?? null, panel: {
        state: selected ? 'bound' : 'choose', selected: selected?.id ?? null,
        choices: multiple ? choices.map(c => ({ id: c.id, name: c.name + ' · ' + c.id.slice(0, 6) })) : [],
      } }
  }

  // Serialize only the short claim phase. Ticket reads remain concurrent.
  function current(force = false, choice?: string): Promise<Route | undefined> {
    const generation = epoch
    const request = pending.then(async () => {
      if (generation !== epoch) throw new BotError('identity')
      let next: Omit<Route, 'token'> | undefined
      try {
        next = await inspect(force, choice)
      } catch (error) {
        verified = undefined
        const state = error instanceof BotError ? error.state : 'profile'
        next = { path: null, repoId: null, address: null, key: state, panel: { state, choices: [], selected: null } }
      }
      if (generation !== epoch) throw new BotError('identity')
      if (!next) {
        active = undefined
        verified = undefined
        return undefined
      }
      const token = active?.key === next.key ? active.token : BOT_PREFIX + next.key + ':' + randomUUID()
      active = { ...next, token }
      return active
    })
    pending = request.then(() => {}, () => {})
    return request
  }
  return {
    current,
    invalidate() { epoch++; active = undefined; verified = undefined },
    async check(token: string, force = true) {
      const route = await current(force)
      if (!route?.path || route.token !== token) throw new BotError('identity')
      return route
    },
  }
}
