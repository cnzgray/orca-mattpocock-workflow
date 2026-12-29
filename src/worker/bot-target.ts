import { isAbsolute } from 'node:path'
import type { BotState } from '../protocol/bot.ts'

export class BotError extends Error {
  readonly state: BotState
  constructor(state: BotState) {
    super(state)
    this.state = state
  }
}

export interface Member {
  id: string
  kind: string
  repoId: string | null
  remote: string | null
  host: string | null
  direct: number
}
export interface Project {
  id: string
  sources: string[]
  members: Member[]
  remote: string | null
  kind: string | null
}
export interface Setup {
  projectId: string
  hostId: string
  repoId: string
  path: string
  memberId?: string | null
  kind?: string | null
  setupState: string
  connectionId?: string | null
  executionHostId?: string | null
  runtimeOwnerEnvironmentId?: string | null
}

export function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9_.:-]{0,255}$/i.test(id)
}

/** Count the complete membership before filtering by readiness or machine. */
export function resolveMembers(project: Project, setups: Setup[]) {
  const { members, sources } = project
  const ids = new Set(sources)
  if (ids.size !== sources.length || !sources.every(validId) ||
      new Set(members.map(m => m.id)).size !== members.length) throw new BotError('format')
  for (const member of members) {
    if (!validId(member.id) || !['folder', 'git'].includes(member.kind) ||
        (member.repoId !== null && !validId(member.repoId))) throw new BotError('format')
    if (member.repoId) ids.add(member.repoId)
  }
  if (new Set(setups.map(s => s.repoId)).size !== setups.length) throw new BotError('identity')
  const multiple = ids.size + members.filter(m => !m.repoId).length > 1 || members.length > 1
  const candidates: { repoId: string; path: string; remote: string | null }[] = []
  for (const setup of setups) {
    if (setup.projectId !== project.id || setup.hostId !== 'local' ||
        setup.connectionId || setup.runtimeOwnerEnvironmentId ||
        (setup.executionHostId && setup.executionHostId !== 'local')) throw new BotError('host')
    if (!ids.has(setup.repoId)) throw new BotError('identity')
    const matching = members.filter(m => m.repoId === setup.repoId)
    const member = matching[0]
    if (matching.length > 1 || (setup.memberId && setup.memberId !== member?.id)) throw new BotError('identity')
    if (setup.setupState !== 'ready' || setup.kind === 'folder' ||
        (member?.kind ?? project.kind) !== 'git' || member?.direct ||
        (member?.host && member.host !== 'local')) continue
    if (!isAbsolute(setup.path) || (setup.kind && setup.kind !== 'git')) throw new BotError('setup')
    if (!multiple && member?.remote && project.remote && member.remote !== project.remote) {
      throw new BotError('identity')
    }
    const remote = member?.remote ?? (multiple && member ? null : project.remote)
    if (!member && sources.length > 1 && !remote) continue
    candidates.push({ repoId: setup.repoId, path: setup.path, remote })
  }
  if (!candidates.length) throw new BotError('setup')
  return { multiple, candidates }
}
