/**
 * 提示词注入的协议：面板把一段手势交给 worker，worker 通过宿主 API
 * 填进当前会话的输入框，或者用同一段提示词开一个新会话。
 *
 * 目标只有两支，界面按它分派而不是拼布尔开关；目标与结果只在面板与 worker
 * 之间流转，不进入工单数据。
 */

/** 面板请求名：读取当前可用的注入能力。 */
export const INJECTION_CAPABILITIES_METHOD = 'prompt.injection'

/** 面板请求名：按目标注入一段提示词。 */
export const INJECTION_APPLY_METHOD = 'prompt.inject'

/** 提示词要送去的会话。 */
export type InjectionTarget = 'current-session' | 'new-session'

/** 一次注入的结果。 */
export type InjectionOutcome =
  /** 已经写进当前会话的输入框。 */
  | 'filled'
  /** 宿主缺能力或找不到输入框，什么都没写。 */
  | 'unavailable'
  /** 新会话请求已交给宿主，是否建成由宿主负责。 */
  | 'requested'

/** 宿主当前能提供哪些注入路径。 */
export interface InjectionCapabilities {
  /** 当前工作区里有一个可写入的 agent 输入框。 */
  readonly canInjectCurrent: boolean
  /** 宿主能在当前工作区里用同一段提示词开新会话。 */
  readonly canStartNewSession: boolean
}

/** 一次注入请求。 */
export interface InjectPromptParams {
  readonly text: string
  readonly target: InjectionTarget
}

/** 一次注入的结果。 */
export interface InjectPromptResult {
  readonly outcome: InjectionOutcome
}
