/**
 * 提示词注入的界面状态：按目标分派、把三态结果翻译成提示。
 * 列表与工单详情共用这一份；菜单本身不持有提示，只发起选择。
 */
import * as React from 'react'

import type { InjectionOutcome, InjectionTarget } from '../protocol/injection.ts'
import { useMessages, type Translate } from './i18n.ts'
import type { PromptInjection } from './prompt-injection.ts'

/** 注入反馈的色调：成功与「已请求」是信息，失败才告警。 */
export type NoticeTone = 'info' | 'error'

/** 注入入口与当前提示。 */
export interface DraftInjection {
  /** 最近一次注入的反馈；null 表示还没注入过。 */
  readonly notice: string | null
  readonly noticeTone: NoticeTone | null
  /** 按目标注入；返回 worker 的处理结果。 */
  readonly inject: (text: string, target: InjectionTarget) => Promise<InjectionOutcome>
}

/**
 * 维护提示词注入的提示状态。
 * @param injection - 面板的注入端口：两项能力与按目标分派的注入。
 * @returns 按目标注入的入口与当前提示。
 */
export function useDraftInjection(injection: PromptInjection): DraftInjection {
  const t = useMessages()
  const [state, setState] = React.useState<InjectionNoticeState | null>(null)
  const notice = state === null ? null : injectionNotice(state.outcome, state.target, t)
  const noticeTone: NoticeTone | null =
    state === null ? null : state.outcome === 'unavailable' ? 'error' : 'info'

  const inject = React.useCallback(
    async (text: string, target: InjectionTarget): Promise<InjectionOutcome> => {
      const outcome = await injection.inject(text, target)
      // 只存结果与目标：语言切换后同一句提示按当前语言重新渲染。
      setState({ outcome, target })
      return outcome
    },
    [injection],
  )

  return { notice, noticeTone, inject }
}

interface InjectionNoticeState {
  readonly outcome: InjectionOutcome
  readonly target: InjectionTarget
}

/**
 * 三态结果对应的反馈；「已请求」明确说成还没完成。
 * @param outcome - 注入结果。
 * @param target - 本次注入的目标会话。
 * @returns 要显示的提示。
 */
function injectionNotice(outcome: InjectionOutcome, target: InjectionTarget, t: Translate): string {
  switch (outcome) {
    case 'filled':
      return t('injection.filled')
    case 'requested':
      return t('injection.requested')
    case 'unavailable':
      return target === 'new-session'
        ? t('injection.unavailableNewSession', { reason: t('injection.noNewSession') })
        : t('injection.unavailableCurrent')
  }
}
