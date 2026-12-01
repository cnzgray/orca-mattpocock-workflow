// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MESSAGES } from '../protocol/i18n.ts'
import type { TicketAuthor, TicketSnapshot } from '../protocol/tracker.ts'
import { keyDown, pointerDown, render, settle, setupDom, teardownDom } from './dom-test-support.ts'
import { buildTicketRows } from './ticket-tree.ts'
import { TicketList } from './ticket-list.tsx'
import { fakeInjection } from './injection-test-support.ts'
import { createPanelClient } from './transport.ts'
import { DEFAULT_ROW_FIELDS } from './view-preference.ts'

const ZH = MESSAGES['zh-CN']
const NOW = Date.parse('2026-06-01T00:00:00Z')

const ALICE: TicketAuthor = { login: 'alice', displayName: 'Alice', avatarUrl: null }

function person(login: string): TicketAuthor {
  return { login, displayName: null, avatarUrl: null }
}

function ticket(ref: string, overrides: Partial<TicketSnapshot> = {}): TicketSnapshot {
  return {
    ref,
    number: Number.parseInt(ref.replace(/^#/, ''), 10),
    title: `票 ${ref}`,
    state: 'open',
    category: null,
    status: 'ready',
    labels: [],
    author: null,
    assignees: [],
    skillAction: 'implement',
    skillActionReason: 'ready-for-agent',
    createdAt: '2026-05-01T00:00:00Z',
    updatedAt: '2026-05-02T00:00:00Z',
    openBlockers: 0,
    ...overrides,
  }
}

function makeList(
  tickets: readonly TicketSnapshot[],
  countRequest: () => void = () => undefined,
): React.ReactElement {
  return (
    <TicketList
      rows={buildTicketRows(tickets, 'flat', new Set())}
      layout="flat"
      emptyText={ZH['tickets.emptyRepo']}
      copied={null}
      injection={fakeInjection()}
      onManualSkill={() => undefined}
      now={NOW}
      backend="github"
      workspaceRoot="/workspace"
      rowFields={DEFAULT_ROW_FIELDS}
      client={createPanelClient(() => {
        countRequest()
        return Promise.reject(new Error('hover 不应发请求'))
      })}
      onOpenEnvCheck={() => undefined}
      onPick={() => undefined}
      onSkillAction={() => undefined}
      onToggleCollapse={() => undefined}
    />
  )
}

function hoverCard(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-testid="ticket-hover-card"]')
}

function mustHoverCard(): HTMLElement {
  const card = hoverCard()
  if (card === null) throw new Error('missing hover card')
  return card
}

function rowContent(index: number): HTMLElement {
  const rows = document.querySelectorAll<HTMLElement>('[data-testid="ticket-row-content"]')
  const row = rows[index]
  if (row === undefined) throw new Error(`missing row ${String(index)}`)
  return row
}

async function pointerOver(element: HTMLElement, pointerType = 'mouse'): Promise<void> {
  await act(async () => {
    const event = new MouseEvent('pointerover', { bubbles: true, relatedTarget: null })
    Object.defineProperty(event, 'pointerType', { value: pointerType })
    element.dispatchEvent(event)
  })
}

async function pointerOut(element: HTMLElement, pointerType = 'mouse'): Promise<void> {
  await act(async () => {
    const event = new MouseEvent('pointerout', {
      bubbles: true,
      relatedTarget: document.body,
    })
    Object.defineProperty(event, 'pointerType', { value: pointerType })
    element.dispatchEvent(event)
  })
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
  await settle()
}

beforeEach(() => {
  setupDom()
  vi.useFakeTimers()
})

afterEach(async () => {
  await teardownDom()
  vi.useRealTimers()
})

describe('工单悬停卡', () => {
  it('停留 350ms 才展开，离开后延迟收起', async () => {
    await render(
      makeList([
        ticket('#1', {
          labels: ['ready-for-agent', 'needs-info'],
          author: ALICE,
          assignees: [person('bob')],
          openBlockers: 2,
          blockedBy: ['#7', '#8'],
          parent: '#9',
          excerpt: '把悬停卡里的正文摘要与评论数补齐。',
          commentCount: 3,
        }),
      ]),
    )
    const target = rowContent(0)

    await pointerOver(target)
    await advance(349)
    expect(hoverCard()).toBeNull()

    await advance(1)
    const card = mustHoverCard()
    expect(card.getAttribute('aria-hidden')).toBe('true')
    expect(card.textContent).toContain('#1')
    expect(card.textContent).toContain('票 #1')
    expect(card.textContent).toContain(ZH['status.ready'])
    expect(card.textContent).toContain('ready-for-agent')
    expect(card.textContent).toContain('needs-info')
    expect(card.textContent).toContain('Alice')
    expect(card.textContent).toContain('@alice')
    expect(card.textContent).toContain('bob')
    expect(card.textContent).toContain(
      ZH['tickets.hover.blockedRefs'].replace('{count}', '2').replace('{refs}', '#7, #8'),
    )
    expect(card.textContent).toContain(
      ZH['tickets.hover.parentOutside'].replace('{parent}', '#9'),
    )
    expect(card.textContent).toContain(ZH['tickets.hover.openHint'])
    expect(card.textContent).toContain('2026-05-01 00:00')
    expect(card.textContent).toContain('31 天前')
    expect(
      document.querySelector<HTMLElement>('[data-testid="hover-excerpt"]')?.textContent,
    ).toBe('把悬停卡里的正文摘要与评论数补齐。')
    expect(document.querySelector<HTMLElement>('[data-testid="hover-comments"]')?.textContent).toBe(
      '3',
    )

    await pointerOut(target)
    await advance(119)
    expect(hoverCard()).not.toBeNull()

    await advance(1)
    expect(hoverCard()).toBeNull()
  })

  it('同一时刻只有一张卡，换行后旧卡立即让位', async () => {
    await render(makeList([ticket('#1'), ticket('#2')]))
    const first = rowContent(0)
    const second = rowContent(1)

    await pointerOver(first)
    await advance(350)
    expect(mustHoverCard().textContent).toContain('票 #1')

    await pointerOver(second)
    expect(hoverCard()).toBeNull()

    await advance(350)
    expect(document.querySelectorAll('[data-testid="ticket-hover-card"]')).toHaveLength(1)
    expect(mustHoverCard().textContent).toContain('票 #2')
  })

  it('Esc 关闭卡片', async () => {
    await render(makeList([ticket('#1')]))
    await pointerOver(rowContent(0))
    await advance(350)
    expect(hoverCard()).not.toBeNull()

    await keyDown(document, 'Escape')
    expect(hoverCard()).toBeNull()
  })

  it('列表滚动时关闭卡片', async () => {
    await render(makeList([ticket('#1')]))
    await pointerOver(rowContent(0))
    await advance(350)
    expect(hoverCard()).not.toBeNull()

    await act(async () => {
      document.querySelector<HTMLElement>('[data-testid="ticket-list"]')?.dispatchEvent(
        new Event('scroll'),
      )
    })
    await settle()
    expect(hoverCard()).toBeNull()
  })

  it('卡片外按下指针时关闭', async () => {
    await render(makeList([ticket('#1')]))
    await pointerOver(rowContent(0))
    await advance(350)
    expect(hoverCard()).not.toBeNull()

    await pointerDown(document.body)
    expect(hoverCard()).toBeNull()
  })

  it('触屏指针不会打开卡片', async () => {
    await render(makeList([ticket('#1')]))
    await pointerOver(rowContent(0), 'touch')
    await advance(400)
    expect(hoverCard()).toBeNull()
  })

  it('悬停不触发 worker 请求', async () => {
    let requests = 0
    await render(
      makeList([ticket('#1')], () => {
        requests += 1
      }),
    )
    await pointerOver(rowContent(0))
    await advance(400)
    expect(hoverCard()).not.toBeNull()

    await pointerOut(rowContent(0))
    await advance(200)
    expect(requests).toBe(0)
  })
})
