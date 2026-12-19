/**
 * 入池命令的技能正文。
 *
 * 正文是给 agent 的指令——把用户的报告写成一张原始工单放进池里，然后停下。
 * 技能名称与标签从 protocol 的流程定义与标签映射读取。
 *
 * Orca 插件不能注册运行时技能，正文以仓库文件 `skills/<命令名>/SKILL.md` 落盘，
 * 由用户显式触发安装动作后复制进 agent 的技能目录。
 */
import {
  FLOW_COMMANDS,
  INTAKE_COMMANDS,
  type IntakeCommandDefinition,
} from '../protocol/flow.ts'
import { MESSAGES } from '../protocol/i18n.ts'
import { TRACKER_LABELS, type TrackerLabelNames } from '../protocol/labels.ts'

/** 技能正文用英文目录渲染：技能是给 agent 读的规约，不随界面语言变化。 */
const EN = MESSAGES['en']

/** 一个入池技能的定义。 */
export interface WorkflowSkillDefinition {
  readonly name: string
  readonly description: string
  /** 技能正文；写入 `SKILL.md` 的 frontmatter 之后。 */
  readonly content: string
}

/**
 * 生成两个入池命令的定义。
 * @param labels - 跟踪器的标签名；测试可注入别的映射。
 * @returns 缺陷与需求两个命令，顺序固定。
 */
export function createWorkflowSkills(
  labels: TrackerLabelNames = TRACKER_LABELS,
): readonly WorkflowSkillDefinition[] {
  return [
    createWorkflowSkill(INTAKE_COMMANDS.bug, labels),
    createWorkflowSkill(INTAKE_COMMANDS.feature, labels),
  ]
}

/**
 * 把技能定义渲染成 `SKILL.md` 的完整内容。
 * @param skill - 技能定义。
 * @returns 带 frontmatter 的 Markdown 文件内容。
 */
export function renderSkillFile(skill: WorkflowSkillDefinition): string {
  return [
    '---',
    `name: ${skill.name}`,
    `description: ${skill.description}`,
    '---',
    '',
    skill.content,
    '',
  ].join('\n')
}

function createWorkflowSkill(
  intake: IntakeCommandDefinition,
  labels: TrackerLabelNames,
): WorkflowSkillDefinition {
  const command = FLOW_COMMANDS[intake.command]
  return {
    name: command.name,
    description: EN[intake.descriptionKey],
    content: intakeContent(intake, labels),
  }
}

function intakeContent(intake: IntakeCommandDefinition, labels: TrackerLabelNames): string {
  const goal = intake.kind === 'bug'
    ? 'File the reported symptom and any known expectations, reproduction steps and context. Leave reproduction and diagnosis to triage.'
    : 'File the problem, desired outcome and any known context. Leave classification, interviews and specifications for later.'
  const labelsToApply = intake.labelRoles.map((role) => labels[role]).join(', ')

  return [
    '## Goal',
    '',
    goal,
    "Use the repository's tracker, terminology and ticket language. Summarize the report in the title. Omit empty fields, placeholders, source paths and line numbers.",
    `Apply only these intake labels: ${labelsToApply}.`,
    '',
    '## Boundaries',
    '',
    '- Search open tickets before filing. Show likely duplicates and wait for confirmation. Follow explicit grouping instructions; ask only if grouping is unclear or the report cannot be described accurately.',
    '- Upload images only when text cannot convey the evidence. If they may expose private data, get consent and redact it first. If uploads are unavailable, describe the evidence safely in text.',
    '- Intake only: do not inspect code, invent parent or blocking relationships, change assignments or create Things tasks.',
    '',
    '## Verify',
    '',
    'Read back the tickets from the tracker or local Markdown. Check the count, titles and bodies against the report and verify the intake labels. If a write is uncertain, search before retrying. Report any unresolved discrepancy instead of filing again.',
    '',
    'On success, return only the ticket links or local paths. Mention any image the user must add manually.',
  ].join('\n')
}