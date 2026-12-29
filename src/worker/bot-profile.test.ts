import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it } from 'vitest'
import { readBinding } from './bot-profile.ts'

const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach(clean => clean()))

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'bot37-'))
  const profile = join(root, 'profiles', 'active')
  mkdirSync(profile, { recursive: true })
  writeFileSync(join(root, 'orca-profile-index.json'), JSON.stringify({
    schemaVersion: 1, activeProfileId: 'active', profiles: [{ id: 'active' }],
  }))
  const file = join(profile, 'profile-state.db')
  writeFileSync(file + '.authority', 'sqlite')
  const db = new DatabaseSync(file)
  cleanups.push(() => { db.close(); rmSync(root, { recursive: true }) })
  db.exec(`pragma journal_mode=wal; pragma user_version=3;
    create table profile_state_meta(key text,value text);
    insert into profile_state_meta values('profile_id','active');
    create table profile_state_documents(domain text primary key, domain_version integer, payload text)`)
  const set = (domain: string, payload: unknown[]) =>
    db.prepare('insert or replace into profile_state_documents values(?,1,?)').run(domain, JSON.stringify(payload))
  const bot = { id: 'bot', folder: 'home', folderWorkspaceId: 'focus', hostId: 'local', unrelated: 'secret' }
  set('bots', [bot])
  set('projects', [{ id: 'git:host/o/r', kind: 'git', sourceRepoIds: ['r'], config: 'secret' }])
  set('projectHostSetups', [])
  const read = () => readBinding(root, 'focus', 'bot', 'home', path => new DatabaseSync(path, { readOnly: true }))
  return { db, read, set, bot, profile }
}

it('rereads the WAL on the same Home and projects only identity fields', () => {
  const { read, set, bot } = fixture()
  expect(read().project).toBeNull()
  set('bots', [{ ...bot, projectId: 'git:host/o/r' }])
  expect(read().project?.sources).toEqual(['r'])
  expect(JSON.stringify(read())).not.toContain('secret')
})

it.each(['version','domain','duplicate','profile','maintenance','identity','invalid field'] as const)(
  'does not route on %s conflict', scenario => {
    const { db, read, set, bot, profile } = fixture()
    switch (scenario) {
      case 'version': db.exec('pragma user_version=4'); break
      case 'domain': db.exec('update profile_state_documents set domain_version=2'); break
      case 'duplicate': set('botsNewerAgents', [bot]); break
      case 'profile': db.exec("update profile_state_meta set value='other'"); break
      case 'maintenance':
        mkdirSync(join(profile, '.profile-state-access', 'maintenance'), { recursive: true })
        break
      case 'identity': set('bots', [{ ...bot, id: 'wrong' }]); break
      case 'invalid field': set('bots', [{ ...bot, projectId: null }]); break
    }
    expect(read).toThrow()
  },
)

it('one claim reads each persisted X → Y → unbound transition without a focus event', async () => {
  const { set, read, bot } = fixture()
  const { createBotRouter } = await import('./bot-router.ts')
  const ids = ['x', 'y']
  const home = { kind: 'folder', path: '/home', id: 'folder:focus', hostId: null, projectId: null }
  const projects = ids.map(id => ({ id, kind: 'git', hostId: 'local', path: '/' + id }))
  const trees = projects.map(p => ({ ...p, id: 'tree-' + p.id, kind: 'worktree', projectId: p.id }))
  const setups = projects.map(p => ({ ...p, projectId: p.id, repoId: p.id, setupState: 'ready' }))
  set('projects', ids.map(id => ({ id, sourceRepoIds: [id], kind: 'git' })))
  set('projectHostSetups', setups)
  const router = createBotRouter({
    call: async method => method === 'workspace.readContext' ? { workspaceId: home.id }
      : method === 'workspace.list' ? { workspaces: [home, ...trees], truncated: false }
      : { projects, truncated: false },
    binding: async () => read(),
    setups: async id => setups.filter(s => s.projectId === id),
    verify: async () => null,
  })
  set('bots', [{ ...bot, projectId: 'x' }])
  const x = await router.current()
  expect(x?.path).toBe('/x')
  set('bots', [{ ...bot, projectId: 'y' }])
  const y = await router.current()
  expect(y?.path).toBe('/y')
  await expect(router.check(x!.token)).rejects.toThrow()
  set('bots', [bot])
  expect(await router.current()).toMatchObject({ path: '/home', panel: { state: 'unbound' } })
  await expect(router.check(y!.token)).rejects.toThrow()
})
