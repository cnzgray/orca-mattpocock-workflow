/**
 * 提示词注入的 worker 实现：Orca 的宿主 API 把「往终端输入框写字」和
 * 「用一段提示词开新会话」只开放给 worker，因此这里经 `orca.host.call`
 * 调 `terminal.sendText` 与 `agent.launch`。
 *
 * 面板只发一段最终文本与目标；写法（`/`、`/skill:`、`$`）由面板按当前客户端解析，
 * worker 不重复一遍。
 */
import { isRecord } from '../core/json.ts'
import type {
  InjectionCapabilities,
  InjectionOutcome,
  InjectionTarget,
} from '../protocol/injection.ts'
import { ERROR_CODES, type RpcResult } from '../protocol/tracker.ts'
import type { OrcaWorkerApi } from './orca-types.ts'
import type { WorkspaceResolver } from './workspace-resolver.ts'

/** 宿主返回的一个 agent 行：只取注入需要的位置与 agent 名。 */
interface AgentRow {
  readonly terminalId: string | null
  readonly agent: string | null
}

/** 当前工作区里可用于注入的目标。 */
interface InjectionTargetInfo {
  readonly workspaceId: string | null
  readonly agent: AgentRow | null
}

const NO_CAPABILITIES: InjectionCapabilities = {
  canInjectCurrent: false,
  canStartNewSession: false,
}

/**
 * 读取当前工作区的注入能力。
 * @param orca - worker API。
 * @param workspace - 当前工作区解析器。
 * @returns 两条路径各自是否可用；读不到时都不可用。
 */
export async function readInjectionCapabilities(
  orca: OrcaWorkerApi,
  workspace: WorkspaceResolver,
): Promise<InjectionCapabilities> {
  try {
    const target = await resolveTarget(orca, workspace)
    return {
      canInjectCurrent: target.agent?.terminalId != null,
      canStartNewSession: target.workspaceId !== null && target.agent?.agent != null,
    }
  } catch {
    return NO_CAPABILITIES
  }
}

/**
 * 按目标注入一段提示词。
 * @param orca - worker API。
 * @param workspace - 当前工作区解析器。
 * @param input - `{ text, target }`；形状不对时返回 `invalid-params`。
 * @returns 三态结果；宿主不支持或调用失败时是 `unavailable`。
 */
export async function injectPrompt(
  orca: OrcaWorkerApi,
  workspace: WorkspaceResolver,
  input: unknown,
): Promise<RpcResult<{ readonly outcome: InjectionOutcome }>> {
  if (!isRecord(input)) return invalidParams()
  const text = input['text']
  const target = input['target']
  if (typeof text !== 'string' || text.length === 0) return invalidParams()
  if (!isInjectionTarget(target)) return invalidParams()

  try {
    const info = await resolveTarget(orca, workspace)
    if (target === 'current-session') {
      const terminalId = info.agent?.terminalId
      if (terminalId == null) return ok('unavailable')
      const result = await orca.host.call('terminal.sendText', {
        terminalId,
        text,
        enter: false,
      })
      const accepted = isRecord(result) && result['accepted'] === true
      return ok(accepted ? 'filled' : 'unavailable')
    }

    if (info.workspaceId === null || info.agent?.agent == null) return ok('unavailable')
    await orca.host.call('agent.launch', {
      workspaceId: info.workspaceId,
      agent: info.agent.agent,
      prompt: text,
    })
    return ok('requested')
  } catch {
    return ok('unavailable')
  }
}

/**
 * 解析当前工作区与可写入的 agent。
 * @param orca - worker API。
 * @param workspace - 当前工作区解析器。
 * @returns 工作区 id 与第一个带终端的 agent；没有时 agent 为 null。
 */
async function resolveTarget(
  orca: OrcaWorkerApi,
  workspace: WorkspaceResolver,
): Promise<InjectionTargetInfo> {
  const resolution = await workspace.resolve()
  if (resolution.status !== 'resolved') return { workspaceId: null, agent: null }
  const workspaceId = resolution.candidate.id
  const agents = await listAgents(orca, workspaceId)
  // 优先选同时有 agent 与终端的行：新会话需要 agent 名，填当前会话需要终端 id。
  const agent =
    agents.find((row) => row.terminalId !== null && row.agent !== null) ??
    agents.find((row) => row.terminalId !== null) ??
    null
  return { workspaceId, agent }
}

/**
 * 列出工作区里的 agent。优先按工作区过滤；旧宿主不认 workspaceId 时退回聚焦工作区。
 * @param orca - worker API。
 * @param workspaceId - 当前工作区 id。
 * @returns agent 行；读不到时为空数组。
 */
async function listAgents(
  orca: OrcaWorkerApi,
  workspaceId: string,
): Promise<readonly AgentRow[]> {
  let result: unknown
  try {
    result = await orca.host.call('agents.list', { workspaceId })
  } catch {
    result = await orca.host.call('agents.list')
  }
  const rows = isRecord(result) ? result['agents'] : undefined
  if (!Array.isArray(rows)) return []
  return rows.flatMap((row) => {
    if (!isRecord(row)) return []
    const terminalId = typeof row['terminalId'] === 'string' ? row['terminalId'] : null
    const agent = typeof row['agent'] === 'string' ? row['agent'] : null
    return [{ terminalId, agent }]
  })
}

function isInjectionTarget(value: unknown): value is InjectionTarget {
  return value === 'current-session' || value === 'new-session'
}

function ok(outcome: InjectionOutcome): RpcResult<{ readonly outcome: InjectionOutcome }> {
  return { ok: true, result: { outcome } }
}

function invalidParams(): RpcResult<never> {
  return {
    ok: false,
    error: {
      code: ERROR_CODES.invalidParams,
      message: '提示词注入需要非空 text 与 current-session / new-session 目标。',
    },
  }
}
