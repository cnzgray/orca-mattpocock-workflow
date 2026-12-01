/**
 * 技能清单：面板自动推荐之外的技能，以及各自适合在什么时候用。
 *
 * 面板只在工单上自动推荐三种动作（triage / diagnose / implement），由
 * `SKILL_ACTION_SKILLS` 决定；其余技能不会由面板替用户触发。这份清单是
 * 「有哪些技能、什么时候用」的唯一来源：帮助页的技能页签与工单详情页的
 * 手动入口都从这里读取，流程定义里出现的 matt 命令也必须在这里有条目。
 *
 * 宿主技能（research / codebase-design / prototype）由用户的技能库提供，
 * 插件只提示场景并拼出手势，不校验是否安装，也不枚举整个技能库。
 */
import { PANEL_SKILLS, SKILL_ACTION_SKILLS } from './env-check.ts'
import type { MessageId } from './i18n.ts'

/** 清单里的一条技能。 */
export interface SkillCatalogEntry {
  /** 稳定标识；消息键与测试按它定位条目。 */
  readonly id: string
  /** 技能命令名，用于拼出手势。 */
  readonly command: string
  /** 显示名（消息目录键）。 */
  readonly labelKey: MessageId
  /** 适用场景的一句话说明（消息目录键）。 */
  readonly scenarioKey: MessageId
  /** 面板是否会在工单上自动推荐。 */
  readonly recommended: boolean
  /** 宿主技能：插件不校验是否安装。 */
  readonly hosted: boolean
}

/**
 * 全部条目。自动推荐组的命令直接引用 `SKILL_ACTION_SKILLS`，不另抄一份名字；
 * 手动组里来自流程的命令引用 `PANEL_SKILLS`，宿主技能用命令名本身。
 */
export const SKILL_CATALOG = {
  triage: {
    id: 'triage',
    command: SKILL_ACTION_SKILLS.triage,
    labelKey: 'skill.catalog.triage.label',
    scenarioKey: 'skill.catalog.triage.scenario',
    recommended: true,
    hosted: false,
  },
  diagnose: {
    id: 'diagnose',
    command: SKILL_ACTION_SKILLS.diagnose,
    labelKey: 'skill.catalog.diagnose.label',
    scenarioKey: 'skill.catalog.diagnose.scenario',
    recommended: true,
    hosted: false,
  },
  implement: {
    id: 'implement',
    command: SKILL_ACTION_SKILLS.implement,
    labelKey: 'skill.catalog.implement.label',
    scenarioKey: 'skill.catalog.implement.scenario',
    recommended: true,
    hosted: false,
  },
  toSpec: {
    id: 'toSpec',
    command: PANEL_SKILLS.toSpec,
    labelKey: 'skill.catalog.toSpec.label',
    scenarioKey: 'skill.catalog.toSpec.scenario',
    recommended: false,
    hosted: false,
  },
  grillWithDocs: {
    id: 'grillWithDocs',
    command: PANEL_SKILLS.grillWithDocs,
    labelKey: 'skill.catalog.grillWithDocs.label',
    scenarioKey: 'skill.catalog.grillWithDocs.scenario',
    recommended: false,
    hosted: false,
  },
  wayfinder: {
    id: 'wayfinder',
    command: PANEL_SKILLS.wayfinder,
    labelKey: 'skill.catalog.wayfinder.label',
    scenarioKey: 'skill.catalog.wayfinder.scenario',
    recommended: false,
    hosted: false,
  },
  toTickets: {
    id: 'toTickets',
    command: PANEL_SKILLS.toTickets,
    labelKey: 'skill.catalog.toTickets.label',
    scenarioKey: 'skill.catalog.toTickets.scenario',
    recommended: false,
    hosted: false,
  },
  codeReview: {
    id: 'codeReview',
    command: PANEL_SKILLS.codeReview,
    labelKey: 'skill.catalog.codeReview.label',
    scenarioKey: 'skill.catalog.codeReview.scenario',
    recommended: false,
    hosted: false,
  },
  pr: {
    id: 'pr',
    command: PANEL_SKILLS.pr,
    labelKey: 'skill.catalog.pr.label',
    scenarioKey: 'skill.catalog.pr.scenario',
    recommended: false,
    hosted: false,
  },
  research: {
    id: 'research',
    command: 'research',
    labelKey: 'skill.catalog.research.label',
    scenarioKey: 'skill.catalog.research.scenario',
    recommended: false,
    hosted: true,
  },
  codebaseDesign: {
    id: 'codebaseDesign',
    command: 'codebase-design',
    labelKey: 'skill.catalog.codebaseDesign.label',
    scenarioKey: 'skill.catalog.codebaseDesign.scenario',
    recommended: false,
    hosted: true,
  },
  prototype: {
    id: 'prototype',
    command: 'prototype',
    labelKey: 'skill.catalog.prototype.label',
    scenarioKey: 'skill.catalog.prototype.scenario',
    recommended: false,
    hosted: true,
  },
} as const satisfies Record<string, SkillCatalogEntry>

/** 清单条目的 id。 */
export type SkillCatalogId = keyof typeof SKILL_CATALOG

/** 按定义顺序排列的全部条目。 */
export const SKILL_CATALOG_ENTRIES: readonly SkillCatalogEntry[] = Object.values(SKILL_CATALOG)

/** 面板自动推荐的技能，顺序与清单一致。 */
export const RECOMMENDED_SKILLS: readonly SkillCatalogEntry[] = SKILL_CATALOG_ENTRIES.filter(
  (entry) => entry.recommended,
)

/** 只由用户手动触发的技能，顺序与清单一致。 */
export const MANUAL_SKILLS: readonly SkillCatalogEntry[] = SKILL_CATALOG_ENTRIES.filter(
  (entry) => !entry.recommended,
)
