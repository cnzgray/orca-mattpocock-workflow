/**
 * 测试用的提示词注入端口：默认两条路径都可用，注入结果是 `filled`。
 * 用例可以关掉任一条能力，或记录每次注入的文本与目标。
 */
import type { InjectionTarget } from '../protocol/injection.ts'
import type { PromptInjection } from './prompt-injection.ts'

/** 假注入端口的选项。 */
export interface FakeInjectionOptions {
  readonly canInjectCurrent?: boolean
  readonly canStartNewSession?: boolean
  readonly onInject?: (text: string, target: InjectionTarget) => void
}

/**
 * 创建一个假注入端口。
 * @param options - 能力开关与注入回调。
 * @returns 可直接传给面板视图的端口。
 */
export function fakeInjection(options: FakeInjectionOptions = {}): PromptInjection {
  return {
    canInjectCurrent: options.canInjectCurrent ?? true,
    canStartNewSession: options.canStartNewSession ?? true,
    refresh: () => undefined,
    inject: async (text, target) => {
      options.onInject?.(text, target)
      return 'filled'
    },
  }
}
