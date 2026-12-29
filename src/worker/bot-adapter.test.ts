import { realpathSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import type { CommandRunner } from '../core/ticket.ts'
import { createBackendResolver } from './backend-resolver.ts'
import { createBotAdapter, verifyCheckout } from './bot-adapter.ts'
import type { OrcaWorkerApi } from './orca-types.ts'

it.each([
  ['github.com/org/repo', 'github'],
  ['gitlab.com/group/sub/repo', 'gitlab'],
  [null, 'markdown'],
] as const)('verifies checkout identity before resolving %s', async (remote, backend) => {
  const path = realpathSync(process.cwd())
  const run: CommandRunner = async (command, args) => {
    if (command === 'glab') return { stdout: 'gitlab.com', stderr: '' }
    const output = remote ? 'origin https://' + remote + '.git (fetch)' : ''
    return { stdout: args[0] === 'rev-parse' ? path : output, stderr: '' }
  }
  await verifyCheckout(run, path, remote)
  expect((await createBackendResolver({ run, now: Date.now })(path)).kind).toBe(backend)
  await expect(verifyCheckout(run, path, 'github.com/other/repo')).rejects.toThrow('remote')
})

it.each(['tree', 'folder:plain', undefined])('does not probe settings or Git for ordinary %s', async id => {
  const call = vi.fn(async (method: string) => method === 'workspace.readContext'
    ? { workspaceId: id }
    : { truncated: false, workspaces: [{ id, kind: 'folder', projectId: null, hostId: null, path: '/plain' }] })
  const run = vi.fn()
  const router = createBotAdapter({ host: { call } } as unknown as OrcaWorkerApi, run)
  expect(await router.current()).toBeUndefined()
  expect(call.mock.calls.flat()).not.toContain('settings.get')
  expect(run).not.toHaveBeenCalled()
})
