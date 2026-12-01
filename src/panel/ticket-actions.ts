/**
 * 工单的技能动作状态：列表行与详情头部的技能徽标共用。
 * 点击工单行只打开详情；复制提示词只由技能徽标触发，
 * 这里记录最近一次复制成功的票，供界面区分「已复制」。
 *
 * 手动技能菜单走另一条路：把提示词注入当前会话或开新会话，
 * 结果由 {@link useDraftInjection} 翻译成一行提示，与复制反馈并存。
 */
import * as React from 'react'

import { MANUAL_SKILLS, type ManualSkillId } from '../protocol/flow.ts'
import type { InjectionTarget } from '../protocol/injection.ts'
import type { SkillCommandStyle } from '../protocol/skill-command.ts'
import type { TicketSnapshot } from '../protocol/tracker.ts'
import {
  usePromptCopy,
  type CopyResult,
  type PromptCopyState,
  type PromptCopy,
} from './injection.ts'
import { useDraftInjection, type NoticeTone } from './draft-injection.ts'
import { manualSkillPrompt, ticketPrompt } from './prompts.ts'
import type { PromptInjection } from './prompt-injection.ts'
import { resolveSkillCommandStyle } from './skill-command.ts'
import type { PanelClient } from './transport.ts'

/** 列表与详情视图需要的动作状态与回调。 */
export interface TicketActionsState {
  /** 最近一次复制成功的工单 `ref`。 */
  readonly copied: string | null
  /** 复制反馈与手动复制区。 */
  readonly copyState: PromptCopyState
  /** 复制一段提示词。 */
  readonly copy: (text: string) => Promise<CopyResult>
  /** 清掉复制反馈。 */
  readonly dismiss: () => void
  /** 复制这张票的提示词。 */
  readonly onSkillAction: (ticket: TicketSnapshot) => void
  /** 最近一次注入的反馈。 */
  readonly notice: string | null
  /** 注入反馈的色调。 */
  readonly noticeTone: NoticeTone | null
  /** 从这张票把一个手动技能注入当前会话或新会话。 */
  readonly onManualSkill: (ticket: TicketSnapshot, skill: ManualSkillId, target: InjectionTarget) => void
  /**
   * 按当前生效的写法复制一段提示词。
   * 写法在点击时解析：用户刚开起别的客户端时，复制到手势也跟着变。
   */
  readonly copyPrompt: (build: (style: SkillCommandStyle) => string) => Promise<void>
}

/**
 * 管理工单提示词的复制与手动技能注入。
 * @param workspaceRoot - 工作区变化时清空复制标记。
 * @param port - 面板的复制端口。
 * @param client - 面板客户端：读当前生效的技能命令写法。
 * @param injection - 面板的提示词注入端口。
 * @returns 状态与回调。
 */
export function useTicketActions(
  workspaceRoot: string | undefined,
  port: PromptCopy,
  client: PanelClient,
  injection: PromptInjection,
): TicketActionsState {
  const [copied, setCopied] = React.useState<string | null>(null)
  const { state, copy, dismiss } = usePromptCopy(port)
  const { notice, noticeTone, inject } = useDraftInjection(injection)

  React.useEffect(() => {
    setCopied(null)
  }, [workspaceRoot])

  const copyPrompt = async (build: (style: SkillCommandStyle) => string): Promise<void> => {
    const style = await resolveSkillCommandStyle(client)
    await copy(build(style))
  }

  const onSkillAction = (ticket: TicketSnapshot): void => {
    void (async () => {
      const style = await resolveSkillCommandStyle(client)
      const prompt = ticketPrompt(ticket, style)
      if (prompt === null) return
      const result = await copy(prompt)
      setCopied(result.outcome === 'copied' ? ticket.ref : null)
    })()
  }

  const onManualSkill = (
    ticket: TicketSnapshot,
    skill: ManualSkillId,
    target: InjectionTarget,
  ): void => {
    void (async () => {
      const style = await resolveSkillCommandStyle(client)
      await inject(manualSkillPrompt(ticket.ref, MANUAL_SKILLS[skill].name, style), target)
    })()
  }

  return {
    copied,
    copyState: state,
    copy,
    dismiss,
    onSkillAction,
    notice,
    noticeTone,
    onManualSkill,
    copyPrompt,
  }
}
