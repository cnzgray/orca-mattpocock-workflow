import { expect, it } from 'vitest'
import { createBotRouter } from './bot-router.ts'
import type { Binding } from './bot-profile.ts'

function fixture(profile = 'test', storage = new Map<string, unknown>()) {
  let active = 'folder:h'
  let project: Binding['project'] = { id: 'p', sources: ['r'], members: [], kind: 'git', remote: 'github.com/o/r' }
  const home = { id: active, path: '/home', hostId: null, projectId: null, kind: 'folder' }
  const setup = { repoId: 'r', path: '/r', setupState: 'ready', hostId: 'local', projectId: 'p', kind: 'git' }
  const tree = { id: 'w', projectId: 'r', path: '/r', kind: 'worktree', hostId: 'local' }
  const catalog = { workspaces: [home, tree], truncated: false }
  const projects = { projects: [{ id: 'r', name: 'r', ...setup }], truncated: false }
  const calls: string[] = []
  const router = createBotRouter({
    call: async method => method === 'workspace.readContext' ? { workspaceId: active }
      : method === 'workspace.list' ? catalog : projects,
    storage: {
      get: async key => storage.get(key),
      set: async (key, value) => { storage.set(key, value) },
    },
    binding: async () => ({ profile, bot: 'b', project, setups: [{ repoId: 'r', host: 'local', state: 'ready', member: null, path: '/r' }] }),
    setups: async () => { calls.push('cli'); return [setup] },
    verify: async () => { calls.push('git'); return null },
  })
  return { router, calls, setup, catalog, focus: (id: string) => { active = id },
    bind: (p: Binding['project']) => { project = p }, project }
}

it('X → Y → unbound at fixed focus revokes both old handles', async () => {
  const { router, setup, bind, project } = fixture()
  const first = await router.current()
  expect(first?.path).toBe('/r')
  bind({ ...project, id: 'y' })
  setup.projectId = 'y'
  const second = await router.current()
  expect(second?.token).not.toBe(first?.token)
  bind(null)
  expect((await router.current())?.panel.state).toBe('unbound')
  await expect(router.check(first!.token)).rejects.toThrow()
  await expect(router.check(second!.token)).rejects.toThrow()
})

it('keeps a verified choice only for an unchanged project member set', async () => {
  const { router, bind, project, calls } = fixture()
  bind({ ...project, sources: ['r', 'other'] })
  const choose = await router.current()
  expect(choose?.panel.state).toBe('choose')
  const selected = await router.current(true, choose!.panel.choices[0]!.id)
  expect(selected?.path).toBe('/r')
  calls.length = 0
  expect((await router.current())?.token).toBe(selected?.token)
  expect(calls).toEqual([])
  router.invalidate()
  expect((await router.current())?.path).toBe('/r')
  bind({ ...project, sources: ['r', 'replacement'] })
  expect((await router.current())?.panel.state).toBe('choose')
})

it('rejects late A after A → B → A and stops when the catalog is truncated', async () => {
  const { router, focus, catalog } = fixture()
  const first = await router.current()
  focus('w')
  router.invalidate()
  expect(await router.current()).toBeUndefined()
  focus('folder:h')
  router.invalidate()
  expect((await router.current())?.token).not.toBe(first?.token)
  await expect(router.check(first!.token)).rejects.toThrow()
  catalog.truncated = true
  expect(await router.current()).toMatchObject({ path: null, panel: { state: 'catalog' } })
})

it('rejects non-local setup before invoking Git', async () => {
  const { router, calls, setup } = fixture()
  setup.hostId = 'ssh:unknown'
  expect((await router.current())?.panel.state).toBe('host')
  expect(calls).toEqual(['cli'])
})

it('rechecks the catalog on a hot claim and rejects changed paths before Git', async () => {
  const { router, catalog, calls } = fixture()
  expect((await router.current())?.path).toBe('/r')
  catalog.workspaces[1]!.path = '/wrong'
  calls.length = 0
  expect(await router.current()).toMatchObject({ path: null, panel: { state: 'catalog' } })
  expect(calls).toEqual([])
})

it('never reuses the previous target on setup failure', async () => {
  const { router, setup, bind } = fixture()
  expect((await router.current())?.panel.state).toBe('bound')
  setup.setupState = 'pending'
  expect(await router.current(true)).toMatchObject({ path: null, panel: { state: 'setup' } })
  bind(null)
  expect((await router.current())?.path).toBe('/home')
})

it('clears the panel on denied access without leaking the driver message', async () => {
  const router = createBotRouter({
    call: async method => method === 'workspace.readContext' ? { workspaceId: 'folder:h' } : {
      truncated: false, workspaces: [{ id: 'folder:h', path: '/home', kind: 'folder', hostId: null, projectId: null }],
    },
    binding: async () => { throw new Error('EACCES /secret/path') },
    setups: async () => [],
    verify: async () => null,
  })
  const route = await router.current()
  expect(route).toMatchObject({ path: null, panel: { state: 'profile' } })
  expect(JSON.stringify(route)).not.toContain('secret')
})

it('restores a chosen member across worker restarts only in the same profile', async () => {
  const storage = new Map<string, unknown>()
  function start(profile: string) {
    const { bind, router, project } = fixture(profile, storage)
    bind({ ...project, sources: ['r', 'other'] })
    return router
  }
  const first = start('one')
  const choose = await first.current()
  await first.current(true, choose!.panel.choices[0]!.id)
  expect((await start('one').current())?.path).toBe('/r')
  expect((await start('two').current())?.path).toBeNull()
  expect(JSON.stringify(Array.from(storage))).not.toContain('/r')
})
