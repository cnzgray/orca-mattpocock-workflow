/** Orca 1.4.326 private format. Never return whole documents or log driver errors. */
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isAbsolute, join } from 'node:path'
import { isRecord } from '../core/json.ts'
import { BotError, validId, type Project } from './bot-target.ts'

interface Database {
  exec(sql: string): void
  prepare(sql: string): { all(...params: string[]): unknown[] }
  close(): void
}

function openDatabase(path: string): Database {
  const { Database } = createRequire(import.meta.url)('bun:sqlite')
  return new Database(path, { readonly: true, create: false })
}

function regular(path: string) {
  const stat = lstatSync(path)
  if (!stat.isFile() || realpathSync(path) !== path) throw new BotError('profile')
  return stat
}

export function readSmallJson(path: string): unknown {
  if (regular(path).size > 1024 * 1024) throw new BotError('format')
  return JSON.parse(readFileSync(path, 'utf8'))
}

function locate(root: string) {
  if (!isAbsolute(root)) throw new BotError('profile')
  const index = readSmallJson(join(realpathSync(root), 'orca-profile-index.json'))
  if (!isRecord(index) || index.schemaVersion !== 1 || !validId(index.activeProfileId) ||
      !Array.isArray(index.profiles) ||
      index.profiles.filter(p => p.id === index.activeProfileId).length !== 1) throw new BotError('format')
  const profile = index.activeProfileId
  const directory = join(realpathSync(root), 'profiles', profile)
  if (realpathSync(directory) !== directory ||
      lstatSync(join(directory, '.profile-state-access', 'maintenance'), { throwIfNoEntry: false })) {
    throw new BotError('profile')
  }
  const path = join(directory, 'profile-state.db')
  const db = regular(path)
  regular(path + '-wal')
  regular(path + '-shm')
  regular(path + '.authority')
  if (readFileSync(path + '.authority', 'utf8').trim() !== 'sqlite') throw new BotError('format')
  return { profile, path, inode: db.ino }
}

export interface Binding {
  profile: string
  bot: string
  project: Project | null
  setups: { repoId: string; host: string; member: string | null; state: string; path: string }[]
}

export function readBinding(root: string, folderId: string, marker: string, folder: string,
  open = openDatabase): Binding {
  const { profile, path, inode } = locate(root)
  const db = open(path)
  function rows(sql: string, ...params: string[]) {
    return db.prepare(sql).all(...params) as Record<string, unknown>[]
  }
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=80; BEGIN')
    const meta = rows("SELECT value FROM profile_state_meta WHERE key='profile_id'")
    if (meta.length !== 1 || meta[0]?.value !== profile) throw new BotError('profile')
    const domains = rows(`SELECT domain, domain_version, json_type(payload) AS shape
      FROM profile_state_documents WHERE domain IN ('bots','botsNewerAgents','projects','projectHostSetups')`)
    if (rows('PRAGMA user_version')[0]?.user_version !== 3 ||
        domains.some(d => d.domain_version !== 1 || d.shape !== 'array') ||
        !domains.some(d => d.domain === 'bots' || d.domain === 'botsNewerAgents')) throw new BotError('format')
    const bots = rows(`SELECT b.value ->> '$.id' AS id, b.value ->> '$.folder' AS folder,
      b.value ->> '$.hostId' AS host, b.value ->> '$.projectId' AS project,
      json_type(b.value,'$.projectId') AS projectType
      FROM profile_state_documents d, json_each(d.payload) b
      WHERE d.domain IN ('bots','botsNewerAgents') AND b.value ->> '$.folderWorkspaceId' = ? LIMIT 2`, folderId)
    const bot = bots[0]
    if (bots.length !== 1 || !bot || bot.id !== marker || bot.folder !== folder) throw new BotError('identity')
    if (bot.host !== 'local') throw new BotError('host')
    const base = { profile, bot: marker }
    if (bot.projectType === null) return { ...base, project: null, setups: [] }
    if (typeof bot.project !== 'string' || !bot.project.split('/').every(validId) || !domains.some(d => d.domain === 'projectHostSetups')) throw new BotError('format')
    const projects = rows(`SELECT p.value ->> '$.kind' AS kind,
      p.value ->> '$.gitRemoteIdentity.canonicalKey' AS remote,
      json_type(p.value,'$.sourceRepoIds') AS sourcesType, p.value ->> '$.sourceRepoIds' AS sources,
      json_type(p.value,'$.members') AS membersType
      FROM profile_state_documents d, json_each(d.payload) p
      WHERE d.domain='projects' AND p.value ->> '$.id'=? LIMIT 2`, bot.project)
    const p = projects[0]
    if (projects.length !== 1 || !p) throw new BotError('identity')
    if (p.sourcesType !== 'array' || (p.membersType !== null && p.membersType !== 'array')) throw new BotError('format')
    const members = rows(`SELECT m.value ->> '$.id' AS id, m.value ->> '$.kind' AS kind,
      m.value ->> '$.repoId' AS repoId, m.value ->> '$.sourceHostId' AS host,
      json_type(m.value,'$.sourcePath') IS NOT NULL AS direct,
      m.value ->> '$.gitRemoteIdentity.canonicalKey' AS remote
      FROM profile_state_documents d, json_each(d.payload) p, json_each(p.value,'$.members') m
      WHERE d.domain='projects' AND p.value ->> '$.id'=? ORDER BY id`, bot.project)
    const setups = rows(`SELECT s.value ->> '$.repoId' AS repoId, s.value ->> '$.hostId' AS host,
      s.value ->> '$.memberId' AS member, s.value ->> '$.setupState' AS state, s.value ->> '$.path' AS path
      FROM profile_state_documents d, json_each(d.payload) s
      WHERE d.domain='projectHostSetups' AND s.value ->> '$.projectId'=? ORDER BY repoId,host`, bot.project)
    const sources: unknown = JSON.parse(String(p.sources))
    if (!Array.isArray(sources) || !sources.every(validId) ||
        (p.kind !== null && p.kind !== 'git' && p.kind !== 'folder') ||
        (p.remote !== null && typeof p.remote !== 'string')) throw new BotError('format')
    const project: Project = {
      id: bot.project, kind: p.kind, remote: p.remote, sources,
      members: members.map(({ id, kind, repoId, host, direct, remote }) => {
        if (!validId(id) || typeof kind !== 'string' || (repoId !== null && !validId(repoId)) ||
            (host !== null && typeof host !== 'string') || (direct !== 0 && direct !== 1) ||
            (remote !== null && typeof remote !== 'string')) throw new BotError('format')
        return { id, kind, repoId, host, direct, remote }
      }),
    }
    return { ...base, project, setups: setups.map(({ repoId, host, member, state, path }) => {
      if (!validId(repoId) || typeof host !== 'string' || (member !== null && !validId(member)) ||
          typeof state !== 'string' || typeof path !== 'string') throw new BotError('format')
      return { repoId, host, member, state, path }
    }) }
  } finally {
    db.close()
    const after = locate(root)
    if (after.profile !== profile || after.inode !== inode) throw new BotError('profile')
  }
}
