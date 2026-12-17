import { describe, expect, it } from 'vitest'

import type { CommandRunner } from '../core/ticket.ts'
import { CommandError } from '../core/tracker-error.ts'
import { ERROR_CODES } from '../protocol/tracker.ts'
import { LINK_OPEN_TIMEOUT_MS, createLinkOpenService } from './link-open-service.ts'

const WORKSPACE = '/repo'
const URL = 'https://example.com/issues/18'

interface Call {
  readonly command: string
  readonly args: readonly string[]
  readonly cwd: string | undefined
  readonly timeoutMs: number | undefined
}

function makeService(options: {
  readonly workspaceRoot?: string | null
  readonly platform?: NodeJS.Platform
  readonly version?: string | Error
  readonly tabCreate?: (args: readonly string[]) => string | Error
  readonly open?: (command: string, args: readonly string[]) => void | Error
} = {}): {
  readonly service: ReturnType<typeof createLinkOpenService>
  readonly calls: Call[]
} {
  const calls: Call[] = []
  const run: CommandRunner = async (command, args, settings) => {
    calls.push({ command, args, cwd: settings?.cwd, timeoutMs: settings?.timeoutMs })
    if (args.includes('--version')) {
      const reply = options.version ?? '1.4.312'
      if (reply instanceof Error) throw reply
      return { stdout: reply, stderr: '' }
    }
    if (command === 'orca') {
      const reply = options.tabCreate?.(args) ?? JSON.stringify({
        id: 'op',
        ok: true,
        result: { browserPageId: 'page-1' },
        _meta: {},
      })
      if (reply instanceof Error) throw reply
      return { stdout: reply, stderr: '' }
    }
    const error = options.open?.(command, args)
    if (error instanceof Error) throw error
    return { stdout: '', stderr: '' }
  }
  const service = createLinkOpenService({
    run,
    getWorkspaceRoot: async () => (options.workspaceRoot === undefined ? WORKSPACE : options.workspaceRoot),
    platform: options.platform ?? 'darwin',
    candidates: () => ['orca'],
  })
  return { service, calls }
}

describe('外链打开服务', () => {
  it('destination=orca 用 Orca 命令行在当前工作区新建浏览器标签页并聚焦', async () => {
    const { service, calls } = makeService()

    const result = await service.handle({ url: URL, destination: 'orca' })

    expect(result).toEqual({ ok: true, result: { opened: true, destination: 'orca' } })
    expect(calls.map((call) => [call.command, call.args])).toEqual([
      ['orca', ['--version']],
      [
        'orca',
        [
          'tab',
          'create',
          '--url',
          URL,
          '--worktree',
          `path:${WORKSPACE}`,
          '--focus',
          '--json',
        ],
      ],
    ])
    expect(calls[1]?.cwd).toBe(WORKSPACE)
    expect(calls[1]?.timeoutMs).toBe(LINK_OPEN_TIMEOUT_MS)
  })

  it('认不到工作区时省略 --worktree，由 Orca 使用当前工作区', async () => {
    const { service, calls } = makeService({ workspaceRoot: null })

    const result = await service.handle({ url: URL, destination: 'orca' })

    expect(result.ok).toBe(true)
    expect(calls[1]?.args).toEqual([
      'tab',
      'create',
      '--url',
      URL,
      '--focus',
      '--json',
    ])
    expect(calls[1]?.cwd).toBeUndefined()
  })

  it('Orca 命令行缺失时返回 orca-missing', async () => {
    const { service } = makeService({
      version: new CommandError('not-found', '找不到可执行文件：orca'),
    })

    const result = await service.handle({ url: URL, destination: 'orca' })

    expect(result).toEqual({
      ok: false,
      error: { code: ERROR_CODES.orcaMissing, message: expect.stringContaining('Orca 命令行') },
    })
  })

  it('Orca CLI 失败时带上 JSON 错误信封里的诊断', async () => {
    const { service } = makeService({
      tabCreate: () =>
        new CommandError(
          'failed',
          '命令退出码 1',
          '',
          1,
          JSON.stringify({ ok: false, error: { code: 'invalid_argument', message: '未知工作区' } }),
        ),
    })

    const result = await service.handle({ url: URL, destination: 'orca' })

    expect(result).toEqual({
      ok: false,
      error: {
        code: ERROR_CODES.internal,
        message: '在 Orca 中打开链接失败：invalid_argument: 未知工作区',
      },
    })
  })

  it('Orca 标签页结果形状不对时按失败返回', async () => {
    const { service } = makeService({ tabCreate: () => '{"ok":true,"result":{}}' })

    const result = await service.handle({ url: URL, destination: 'orca' })

    expect(result.ok).toBe(false)
  })

  it('destination=external 在 macOS 调 open 打开默认浏览器', async () => {
    const { service, calls } = makeService({ platform: 'darwin' })

    const result = await service.handle({ url: URL, destination: 'external' })

    expect(result).toEqual({ ok: true, result: { opened: true, destination: 'external' } })
    expect(calls.map((call) => [call.command, call.args])).toEqual([['open', [URL]]])
  })

  it('destination=external 在 Linux 调 xdg-open，mailto 也允许', async () => {
    const { service, calls } = makeService({ platform: 'linux' })

    const result = await service.handle({
      url: 'mailto:dev@example.com',
      destination: 'external',
    })

    expect(result.ok).toBe(true)
    expect(calls.map((call) => [call.command, call.args])).toEqual([
      ['xdg-open', ['mailto:dev@example.com']],
    ])
  })

  it('拒绝非法 URL 与 mailto 的 Orca 标签页', async () => {
    const { service, calls } = makeService()

    for (const input of [
      { url: 'javascript:alert(1)', destination: 'external' },
      { url: 'file:///etc/passwd', destination: 'orca' },
      { url: 'mailto:dev@example.com', destination: 'orca' },
      { url: 'not a url', destination: 'external' },
      { url: URL, destination: 'unknown' },
    ]) {
      const result = await service.handle(input)
      expect(result.ok).toBe(false)
    }
    expect(calls).toEqual([])
  })
})
