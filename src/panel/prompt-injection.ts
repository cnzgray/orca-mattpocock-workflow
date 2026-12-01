/**
 * 提示词注入端口：Orca 的宿主 API 允许插件向当前工作区的 agent 输入框写字，
 * 也能用同一段提示词开一个新会话。两条路径都在 worker 里执行（宿主 API 只对
 * worker 开放），面板只负责读能力、发起请求与展示结果。
 */
import * as React from 'react'

import type {
  InjectPromptParams,
  InjectionCapabilities,
  InjectionOutcome,
  InjectionTarget,
} from '../protocol/injection.ts'
import type { PanelClient } from './transport.ts'

/** 面板的注入入口：两项能力各自独立，主键的可用性不依赖新会话能力。 */
export interface PromptInjection extends InjectionCapabilities {
  /** 重新探测宿主能力；菜单打开时调用，工作区刚起会话也能立刻用。 */
  refresh(): void
  /**
   * 按目标注入提示词。
   * @param text - 提示词；两条路径共用同一段文本。
   * @param target - 当前会话或新会话。
   * @returns 三态结果，界面据此给不同反馈。
   */
  inject(text: string, target: InjectionTarget): Promise<InjectionOutcome>
}

const NO_CAPABILITIES: InjectionCapabilities = {
  canInjectCurrent: false,
  canStartNewSession: false,
}

/**
 * 创建面板的注入端口。
 * @param client - 面板客户端；能力探测与实际注入都经它转给 worker。
 * @param workspaceRoot - 当前工作区；变化时重新探测。
 * @param refreshToken - 外部刷新信号；变了也重新探测。
 * @returns 当前能力与注入入口。
 */
export function usePromptInjection(
  client: PanelClient,
  workspaceRoot: string | undefined,
  refreshToken = 0,
): PromptInjection {
  const [capabilities, setCapabilities] =
    React.useState<InjectionCapabilities>(NO_CAPABILITIES)

  const refresh = React.useCallback((): void => {
    try {
      void client
        .injectionCapabilities()
        .then((result) => {
          setCapabilities(result.ok ? result.result : NO_CAPABILITIES)
        })
        .catch(() => {
          setCapabilities(NO_CAPABILITIES)
        })
    } catch {
      // 旧客户端或测试桩没有这个方法：注入入口保持不可用，不影响面板其余部分。
      setCapabilities(NO_CAPABILITIES)
    }
  }, [client])

  React.useEffect(() => {
    refresh()
  }, [refresh, workspaceRoot, refreshToken])

  const inject = React.useCallback(
    async (text: string, target: InjectionTarget): Promise<InjectionOutcome> => {
      try {
        const params: InjectPromptParams = { text, target }
        const result = await client.injectPrompt(params)
        return result.ok ? result.result.outcome : 'unavailable'
      } catch {
        return 'unavailable'
      }
    },
    [client],
  )

  return React.useMemo(
    () => ({ ...capabilities, refresh, inject }),
    [capabilities, refresh, inject],
  )
}
