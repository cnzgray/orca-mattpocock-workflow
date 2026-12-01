import { describe, expect, it } from 'vitest'

import { SKILL_ACTION_SKILLS } from './env-check.ts'
import { FLOW_COMMANDS, FLOW_DIAGRAMS, NEXT_STEPS, type FlowCommandId } from './flow.ts'
import {
  MANUAL_SKILLS,
  RECOMMENDED_SKILLS,
  SKILL_CATALOG_ENTRIES,
} from './skills.ts'

const flowCommands = Object.values(FLOW_COMMANDS)
const catalogCommands = new Set(SKILL_CATALOG_ENTRIES.map((entry) => entry.command))

describe('技能清单', () => {
  it('自动推荐组恰好是面板会注入的三个技能', () => {
    expect(RECOMMENDED_SKILLS.map((entry) => entry.command).sort()).toEqual(
      Object.values(SKILL_ACTION_SKILLS).sort(),
    )
    for (const entry of RECOMMENDED_SKILLS) expect(entry.recommended).toBe(true)
    for (const entry of MANUAL_SKILLS) expect(entry.recommended).toBe(false)
  })

  it('流程里的每个 matt 命令都在清单里有条目', () => {
    const matt = flowCommands.filter((command) => command.owner === 'matt')
    expect(matt.length).toBeGreaterThan(0)
    for (const command of matt) expect(catalogCommands.has(command.name), command.name).toBe(true)
  })

  it('清单里的非宿主技能都在流程定义里', () => {
    const known = new Set<string>(flowCommands.map((command) => command.name))
    for (const entry of SKILL_CATALOG_ENTRIES) {
      if (entry.hosted) continue
      expect(known.has(entry.command), entry.id).toBe(true)
    }
  })

  it('候选下一步的命令都在清单里', () => {
    for (const step of Object.values(NEXT_STEPS)) {
      expect(catalogCommands.has(FLOW_COMMANDS[step.command].name), step.command).toBe(true)
    }
  })

  it('流程图里出现的 matt 命令都在清单里', () => {
    const shown = new Set<FlowCommandId>()
    for (const diagram of FLOW_DIAGRAMS) {
      for (const row of diagram.rows) {
        for (const node of row.nodes) {
          if (node.command !== null) shown.add(node.command)
        }
      }
    }

    for (const id of shown) {
      const command = FLOW_COMMANDS[id]
      if (command.owner !== 'matt') continue
      expect(catalogCommands.has(command.name), id).toBe(true)
    }
  })

  it('宿主技能不在流程定义里，插件只列不校验', () => {
    const hosted = SKILL_CATALOG_ENTRIES.filter((entry) => entry.hosted)
    expect(hosted.map((entry) => entry.command).sort()).toEqual([
      'codebase-design',
      'prototype',
      'research',
    ])

    const flowNames = new Set<string>(flowCommands.map((command) => command.name))
    for (const entry of hosted) expect(flowNames.has(entry.command), entry.id).toBe(false)
  })

  it('清单没有重复命令', () => {
    const commands = SKILL_CATALOG_ENTRIES.map((entry) => entry.command)
    expect(new Set(commands).size).toBe(commands.length)
  })
})
