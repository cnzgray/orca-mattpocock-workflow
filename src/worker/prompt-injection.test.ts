import { describe, expect, it, vi } from 'vitest'

import { ERROR_CODES } from '../protocol/tracker.ts'
import type { OrcaWorkerApi } from './orca-types.ts'
import { injectPrompt, readInjectionCapabilities } from './prompt-injection.ts'
import type { WorkspaceResolver, WorkspaceResolution } from './workspace-resolver.ts'

const AGENT = { agent: 'claude', terminalId: 'term-1', state: 'done' }

/** 只实现提示词注入会走到的宿主方法。 */
function fakeOrca(
  options: {
    readonly agents?: readonly unknown[]
    readonly accepted?: boolean
    readonly fail?: string
    readonly onCall?: (method: string, params: unknown) => void
  } = {},
): OrcaWorkerApi {
  const call = vi.fn(async (method: string, params?: unknown) => {
    options.onCall?.(method, params ?? null)
    if (options.fail === method) throw new Error('host failed')
    if (method === 'agents.list') return { agents: options.agents ?? [AGENT] }
    if (method === 'terminal.sendText') return { accepted: options.accepted ?? true }
    if (method === 'agent.launch') return { terminalId: 'term-2' }
    throw new Error(`unexpected host method ${method}`)
  })
  return {
    api: { major: 1, minor: 10 },
    host: { call, has: () => true },
    grantedCapabilities: ['agent:read', 'terminal:send', 'agent:launch'],
  } as unknown as OrcaWorkerApi
}

/** 已认领或认领不到的工作区；注入只需要 id 与状态。 */
function workspace(status: 'resolved' | 'unresolved' = 'resolved'): WorkspaceResolver {
  const resolution: WorkspaceResolution =
    status === 'resolved'
      ? {
          status: 'resolved',
          root: '/ws',
          contextKey: 'ctx',
          candidate: {
            id: 'ws-1',
            name: 'ws',
            path: '/ws',
            branch: 'main',
            project: 'repo',
            kind: 'worktree',
          },
        }
      : { status: 'unresolved', contextKey: 'ctx', candidates: [] }
  return {
    resolve: async () => resolution,
    invalidate: () => undefined,
    prefer: async () => undefined,
  }
}

describe('读注入能力', () => {
  it('有一个带终端的 agent 时两条路径都可用', async () => {
    await expect(readInjectionCapabilities(fakeOrca(), workspace())).resolves.toEqual({
      canInjectCurrent: true,
      canStartNewSession: true,
    })
  })

  it('没有 agent 时两条路径都不可用', async () => {
    await expect(readInjectionCapabilities(fakeOrca({ agents: [] }), workspace())).resolves.toEqual({
      canInjectCurrent: false,
      canStartNewSession: false,
    })
  })

  it('认不到工作区时两条路径都不可用', async () => {
    await expect(readInjectionCapabilities(fakeOrca(), workspace('unresolved'))).resolves.toEqual({
      canInjectCurrent: false,
      canStartNewSession: false,
    })
  })

  it('宿主调用失败时降级为不可用', async () => {
    await expect(
      readInjectionCapabilities(fakeOrca({ fail: 'agents.list' }), workspace()),
    ).resolves.toEqual({ canInjectCurrent: false, canStartNewSession: false })
  })
})

describe('注入提示词', () => {
  it('当前会话把文本写进 agent 终端，不按回车', async () => {
    const calls: { method: string; params: unknown }[] = []
    const orca = fakeOrca({
      onCall: (method, params) => {
        calls.push({ method, params })
      },
    })

    await expect(
      injectPrompt(orca, workspace(), { text: '/research #12', target: 'current-session' }),
    ).resolves.toEqual({ ok: true, result: { outcome: 'filled' } })
    expect(calls).toContainEqual({
      method: 'terminal.sendText',
      params: { terminalId: 'term-1', text: '/research #12', enter: false },
    })
  })

  it('新会话把同一段文本交给 agent.launch', async () => {
    const calls: { method: string; params: unknown }[] = []
    const orca = fakeOrca({
      onCall: (method, params) => {
        calls.push({ method, params })
      },
    })

    await expect(
      injectPrompt(orca, workspace(), { text: '/research #12', target: 'new-session' }),
    ).resolves.toEqual({ ok: true, result: { outcome: 'requested' } })
    expect(calls).toContainEqual({
      method: 'agent.launch',
      params: { workspaceId: 'ws-1', agent: 'claude', prompt: '/research #12' },
    })
  })

  it('终端拒绝时返回 unavailable', async () => {
    await expect(
      injectPrompt(fakeOrca({ accepted: false }), workspace(), {
        text: '/research #12',
        target: 'current-session',
      }),
    ).resolves.toEqual({ ok: true, result: { outcome: 'unavailable' } })
  })

  it('没有 agent 时新会话不可用', async () => {
    await expect(
      injectPrompt(fakeOrca({ agents: [] }), workspace(), {
        text: '/research #12',
        target: 'new-session',
      }),
    ).resolves.toEqual({ ok: true, result: { outcome: 'unavailable' } })
  })

  it('参数不对时返回 invalid-params', async () => {
    const result = await injectPrompt(fakeOrca(), workspace(), {
      text: '',
      target: 'current-session',
    })
    expect(result).toMatchObject({ ok: false, error: { code: ERROR_CODES.invalidParams } })
  })

  it('宿主调用失败时返回 unavailable', async () => {
    await expect(
      injectPrompt(fakeOrca({ fail: 'terminal.sendText' }), workspace(), {
        text: '/research #12',
        target: 'current-session',
      }),
    ).resolves.toEqual({ ok: true, result: { outcome: 'unavailable' } })
  })
})
