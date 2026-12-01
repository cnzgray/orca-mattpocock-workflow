/**
 * 工单列表。每行左边是编号与标题，标题下一行是状态与分类；右边是技能按钮，
 * 不可开工时换成原因徽标。点击整行或标题打开这张票的详情，不复制提示词；
 * 编号在有远端链接时是独立的复制入口，点击只写剪贴板；提示词复制仍只走技能按钮。
 */
import * as React from 'react'

import type { BackendKind } from '../protocol/backend.ts'
import { TRIAGE_LABELS } from '../protocol/labels.ts'
import type { ErrorCode, TicketAuthor, TicketSnapshot } from '../protocol/tracker.ts'
import type { ManualSkillId } from '../protocol/flow.ts'
import type { InjectionTarget } from '../protocol/injection.ts'
import { authorName } from './author-text.ts'
import type { HoverAnchor } from './hover-card-position.ts'
import { useMessages } from './i18n.ts'
import { formatRelativeTime } from './relative-time.ts'
import { SkillActionBadge } from './skill-action-badge.tsx'
import { ManualSkillsMenu } from './manual-skills.tsx'
import type { PromptInjection } from './prompt-injection.ts'
import type { PanelClient } from './transport.ts'
import {
  CARD_ACTION_BADGE_STYLE,
  CARD_FOCUSED_STYLE,
  CARD_ROW_STYLE,
  CARD_STYLE,
  CARD_TITLE_STYLE,
  CARD_TITLE_TEXT_STYLE,
  CATEGORY_BADGES,
  COLORS,
  EMPTY_STYLE,
  LIST_STYLE,
  NUMBER_BADGE_STYLE,
  REF_COPY_BUTTON_STYLE,
  STATUS_BADGES,
  STATUS_DOT_STYLE,
} from './task-panel-styles.ts'
import {
  ASSIGNEE_GROUP_STYLE,
  ASSIGNEE_MORE_STYLE,
  AUTHOR_GROUP_STYLE,
  CARD_MAIN_STYLE,
  CARD_META_STYLE,
  COLLAPSE_BUTTON_STYLE,
  COLLAPSE_SPACER_STYLE,
  LABEL_BADGE_STYLE,
  PARENT_BADGE_STYLE,
  PERSON_NAME_STYLE,
  PERSON_ROLE_STYLE,
  PERSON_STYLE,
  ROW_AGE_STYLE,
} from './ticket-row-styles.ts'
import { CopyFailure, type CopyState } from './ticket-detail-fields.tsx'
import { useCopyLink } from './ticket-detail-hooks.ts'
import { VISUALLY_HIDDEN_STYLE } from './ticket-detail-styles.ts'
import { TicketHoverCard } from './ticket-hover-card.tsx'
import { STATUS_LABEL_KEYS } from './ticket-visuals.tsx'
import type { RowFields } from './view-preference.ts'
import { UserAvatar } from './user-avatar.tsx'
import type { TicketLayout, TicketTreeRow } from './ticket-tree.ts'
import {
  WorktreeCreateButton,
  WorktreeOutcome,
  useWorktreeCreate,
  worktreeAvailability,
} from './worktree-action.tsx'

/** 工单列表依赖。 */
export interface TicketListProps {
  /** 渲染行：平铺是每票一行，父子模式带深度、折叠与父级提示。 */
  readonly rows: readonly TicketTreeRow[]
  /** 当前布局；平铺模式不显示任何父子装饰。 */
  readonly layout: TicketLayout
  /** 列表为空时的提示：区分仓库本来没有工单和被筛选条件过滤掉。 */
  readonly emptyText: string
  /** 最近一次复制成功的工单 `ref`。 */
  readonly copied: string | null
  /** 从概览跳过来要定位的工单 `ref`；只高亮，不改其他状态。 */
  readonly focused?: string | null | undefined
  /** 当前时间（毫秒），用于行内的相对创建时间。 */
  readonly now: number
  /** 行内可选信息的显示开关。 */
  readonly rowFields: RowFields
  /** 当前快照的后端：本地 Markdown 不提供建 worktree 入口。 */
  readonly backend: BackendKind
  readonly workspaceRoot: string | undefined
  readonly client: PanelClient
  readonly onOpenEnvCheck: (code: ErrorCode) => void
  readonly onPick: (ticket: TicketSnapshot) => void
  readonly onSkillAction: (ticket: TicketSnapshot) => void
  /** 提示词注入端口；开放工单的行内菜单用它。 */
  readonly injection: PromptInjection
  /** 从一行把手动技能注入当前会话或新会话。 */
  readonly onManualSkill: (
    ticket: TicketSnapshot,
    skill: ManualSkillId,
    target: InjectionTarget,
  ) => void
  /** 折叠或展开一张父票的整棵子树。 */
  readonly onToggleCollapse: (ref: string) => void
}

/** 本地 Markdown 路径在卡片里的显示上限；再长就从中间截断。 */
const REF_DISPLAY_LIMIT = 40

/** 分类之外最多显示几个标签；超出的折成 `+N`，窄面板不被撑破。 */
const MAX_EXTRA_LABELS = 3

/** 行内最多显示几个分配人登录名；超出的折成 `+N`，完整名单在悬停卡里。 */
const MAX_ROW_ASSIGNEES = 2

/** 悬停卡的展开延时：扫过列表时不闪，停留才展开。 */
const HOVER_OPEN_DELAY_MS = 350

/** 指针离开行或卡后的收尾宽限：允许指针从行移到卡上。 */
const HOVER_CLOSE_DELAY_MS = 120

/** 悬停卡当前锚定的行；`anchor` 是行内容区的视口矩形。 */
interface HoverState {
  readonly ref: string
  readonly anchor: HoverAnchor
}

/** 清掉一个定时器；重复调用安全。 */
function clearTimer(timer: { current: number | null }): void {
  if (timer.current === null) return
  window.clearTimeout(timer.current)
  timer.current = null
}

/**
 * 渲染过滤、排序后的工单。
 * @param props - 工单、复制状态与点击回调。
 * @returns 卡片列表或空状态。
 */
export function TicketList(props: TicketListProps): React.ReactElement {
  const [hovered, setHovered] = React.useState<HoverState | null>(null)
  const listRef = React.useRef<HTMLDivElement>(null)
  const openTimer = React.useRef<number | null>(null)
  const closeTimer = React.useRef<number | null>(null)
  const hoveredRef = React.useRef<string | null>(null)

  const closeHover = React.useCallback((): void => {
    clearTimer(openTimer)
    clearTimer(closeTimer)
    hoveredRef.current = null
    setHovered(null)
  }, [])

  const scheduleClose = React.useCallback((): void => {
    clearTimer(closeTimer)
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null
      hoveredRef.current = null
      setHovered(null)
    }, HOVER_CLOSE_DELAY_MS)
  }, [])

  const openHover = React.useCallback((ref: string, anchor: HoverAnchor): void => {
    clearTimer(openTimer)
    clearTimer(closeTimer)
    // 换行时旧卡立刻让位；新卡仍要等满停留时间，扫过列表不会连环弹。
    if (hoveredRef.current !== null && hoveredRef.current !== ref) {
      hoveredRef.current = null
      setHovered(null)
    }
    openTimer.current = window.setTimeout(() => {
      openTimer.current = null
      hoveredRef.current = ref
      setHovered({ ref, anchor })
    }, HOVER_OPEN_DELAY_MS)
  }, [])

  const leaveHover = React.useCallback(
    (ref: string): void => {
      clearTimer(openTimer)
      if (hoveredRef.current === ref) scheduleClose()
    },
    [scheduleClose],
  )

  const enterCard = React.useCallback((): void => {
    clearTimer(closeTimer)
  }, [])

  const leaveCard = React.useCallback((): void => {
    scheduleClose()
  }, [scheduleClose])

  // 卸载时清掉两个定时器；卡片关闭后监听器随 effect 一起移除。
  React.useEffect(
    () => () => {
      clearTimer(openTimer)
      clearTimer(closeTimer)
    },
    [],
  )

  const hoverActive = hovered !== null
  React.useEffect(() => {
    if (!hoverActive) return undefined
    const list = listRef.current
    const onScroll = (): void => {
      closeHover()
    }
    const onResize = (): void => {
      closeHover()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeHover()
    }
    const onPointerDown = (): void => {
      closeHover()
    }
    const onBlur = (): void => {
      closeHover()
    }
    list?.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    window.addEventListener('blur', onBlur)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      list?.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [hoverActive, closeHover])

  // 快照刷新或筛选把这张票移出列表时，别留下指向不存在行的卡片。
  React.useEffect(() => {
    if (hovered === null) return
    if (props.rows.some((row) => row.ticket.ref === hovered.ref)) return
    closeHover()
  }, [props.rows, hovered, closeHover])

  if (props.rows.length === 0) {
    return (
      <div data-testid="empty" style={EMPTY_STYLE}>
        {props.emptyText}
      </div>
    )
  }

  // 只有列表里真有可折叠的父票时才考虑留折叠槽位；全是叶子就不留，
  // 否则父子模式下每张卡片左侧都会白空一块。
  const hasCollapsible =
    props.layout === 'hierarchy' && props.rows.some((row) => row.hasChildren)
  const activeRow =
    hovered === null
      ? undefined
      : props.rows.find((row) => row.ticket.ref === hovered.ref)

  return (
    <>
      <div ref={listRef} role="list" data-testid="ticket-list" style={LIST_STYLE}>
        {props.rows.map((row) => (
          <TicketRow
            key={row.ticket.ref}
            row={row}
            layout={props.layout}
            // 顶层叶子不留槽位：左侧空白会被误认成子级缩进。
            // 子级叶子仍留，和同层父票的标题左缘对齐。
            reserveCollapseSlot={hasCollapsible && (row.hasChildren || row.depth > 0)}
            copied={row.ticket.ref === props.copied && row.ticket.skillAction !== 'none'}
            focused={row.ticket.ref === props.focused}
            now={props.now}
            rowFields={props.rowFields}
            backend={props.backend}
            workspaceRoot={props.workspaceRoot}
            client={props.client}
            onOpenEnvCheck={props.onOpenEnvCheck}
            onPick={props.onPick}
            onSkillAction={props.onSkillAction}
            injection={props.injection}
            onManualSkill={props.onManualSkill}
            onToggleCollapse={props.onToggleCollapse}
            onHoverStart={openHover}
            onHoverEnd={leaveHover}
          />
        ))}
      </div>
      {hovered === null || activeRow === undefined ? null : (
        <TicketHoverCard
          key={activeRow.ticket.ref}
          ticket={activeRow.ticket}
          rows={props.rows}
          anchor={hovered.anchor}
          now={props.now}
          onPointerEnter={enterCard}
          onPointerLeave={leaveCard}
        />
      )}
    </>
  )
}

/** 每层缩进的像素数；固定且较小，窄侧栏优先。 */
const INDENT_STEP = 12

const TicketRow = React.memo(function TicketRow(props: {
  readonly row: TicketTreeRow
  readonly layout: TicketLayout
  /** 是否在左侧留折叠槽位；列表里没有父票时为 false。 */
  readonly reserveCollapseSlot: boolean
  readonly copied: boolean
  readonly focused: boolean
  readonly now: number
  /** 行内可选信息的显示开关。 */
  readonly rowFields: RowFields
  /** 当前快照的后端：本地 Markdown 不提供建 worktree 入口。 */
  readonly backend: BackendKind
  readonly workspaceRoot: string | undefined
  readonly client: PanelClient
  readonly onOpenEnvCheck: (code: ErrorCode) => void
  readonly onPick: (ticket: TicketSnapshot) => void
  readonly onSkillAction: (ticket: TicketSnapshot) => void
  readonly injection: PromptInjection
  readonly onManualSkill: (
    ticket: TicketSnapshot,
    skill: ManualSkillId,
    target: InjectionTarget,
  ) => void
  readonly onToggleCollapse: (ref: string) => void
  readonly onHoverStart: (ref: string, anchor: HoverAnchor) => void
  readonly onHoverEnd: (ref: string) => void
}): React.ReactElement {
  const { ticket } = props.row
  const t = useMessages()
  const display = refDisplay(ticket)
  const link = useCopyLink(ticket.url ?? null)
  const worktree = useWorktreeCreate(props.client, props.workspaceRoot, ticket)
  const availability = worktreeAvailability(ticket, props.backend, props.workspaceRoot, t)
  const hierarchy = props.layout === 'hierarchy'
  const indent = hierarchy ? props.row.depth * INDENT_STEP : 0

  return (
    <div
      role="listitem"
      data-testid="ticket-row-item"
      data-depth={props.row.depth}
      data-parent-outside={hierarchy && props.row.parentOutsideView ? 'true' : undefined}
      style={indent === 0 ? undefined : { paddingLeft: indent }}
    >
      <div
        data-hover="card"
        // 卡片的表面在这一层：空白页边距也算行的一部分。按钮是键盘可达的打开入口，
        // 它的点击会和这里一样冒泡上来，所以只在行容器上挂一次。
        onClick={() => {
          props.onPick(ticket)
        }}
        style={{ ...CARD_ROW_STYLE, ...(props.focused ? CARD_FOCUSED_STYLE : undefined) }}
      >
        {props.reserveCollapseSlot ? (
          <div style={CARD_MAIN_STYLE}>
            <CollapseControl
              row={props.row}
              onToggle={() => {
                props.onToggleCollapse(ticket.ref)
              }}
            />
            <RowContent
              ticket={ticket}
              display={display}
              focused={props.focused}
              now={props.now}
              rowFields={props.rowFields}
              row={props.row}
              hierarchy={hierarchy}
              onHoverStart={props.onHoverStart}
              onHoverEnd={props.onHoverEnd}
              copy={link.copy}
              onCopy={link.onCopy}
              onOpen={() => {
                props.onPick(ticket)
              }}
            />
          </div>
        ) : (
          <RowContent
            ticket={ticket}
            display={display}
            focused={props.focused}
            now={props.now}
            rowFields={props.rowFields}
            row={props.row}
            hierarchy={hierarchy}
            onHoverStart={props.onHoverStart}
            onHoverEnd={props.onHoverEnd}
            copy={link.copy}
            onCopy={link.onCopy}
            onOpen={() => {
              props.onPick(ticket)
            }}
          />
        )}
        <div style={ACTION_COLUMN_STYLE}>
          <SkillActionBadge
            ticket={ticket}
            copied={props.copied}
            onSkillAction={props.onSkillAction}
            style={CARD_ACTION_BADGE_STYLE}
          />
          {ticket.state === 'open' ? (
            <ManualSkillsMenu
              refText={ticket.ref}
              injection={props.injection}
              onPick={(skill, target) => {
                props.onManualSkill(ticket, skill, target)
              }}
            />
          ) : null}
          <WorktreeCreateButton
            availability={availability}
            busy={worktree.busy}
            onClick={worktree.create}
            compact
          />
        </div>
      </div>
      <WorktreeOutcome
        error={worktree.error}
        result={worktree.result}
        onOpenEnvCheck={props.onOpenEnvCheck}
        compact
      />
      <CopyFailure
        copy={link.copy}
        url={ticket.url ?? null}
        errorTestId="ticket-copy-error"
        inputTestId="ticket-link"
      />
    </div>
  )
})

/** 行内容：编号与标题共处一行内流，下面是元信息；点击冒泡到卡片打开详情。 */
function RowContent(props: {
  readonly ticket: TicketSnapshot
  readonly display: { readonly text: string; readonly full?: string }
  readonly focused: boolean
  readonly now: number
  /** 行内可选信息的显示开关。 */
  readonly rowFields: RowFields
  readonly row: TicketTreeRow
  readonly hierarchy: boolean
  readonly copy: CopyState
  readonly onCopy: () => void
  readonly onOpen: () => void
  readonly onHoverStart: (ref: string, anchor: HoverAnchor) => void
  readonly onHoverEnd: (ref: string) => void
}): React.ReactElement {
  return (
    <div
      data-testid="ticket-row-content"
      style={CARD_STYLE}
      onPointerEnter={(event) => {
        // 触屏没有悬停语义：点按会先触发 pointerenter，不能把它当成停留。
        if (event.pointerType === 'touch') return
        // 触发区只有标题与元信息，定位却对齐整张行卡片，卡片左缘不会比行缩进。
        const surface = event.currentTarget.closest('[data-hover="card"]')
        const rect = (surface ?? event.currentTarget).getBoundingClientRect()
        props.onHoverStart(props.ticket.ref, {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        })
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'touch') return
        props.onHoverEnd(props.ticket.ref)
      }}
    >
      <span style={CARD_TITLE_STYLE}>
        <TicketRef
          ticket={props.ticket}
          display={props.display}
          copy={props.copy}
          onCopy={props.onCopy}
        />
        <span
          role="button"
          tabIndex={0}
          data-testid="ticket-row"
          data-ref={props.ticket.ref}
          data-focused={props.focused ? 'true' : undefined}
          style={CARD_TITLE_TEXT_STYLE}
          onKeyDown={(event) => {
            // 标题不再是原生按钮：Enter / Space 自己接住，键盘仍然能打开详情。
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            props.onOpen()
          }}
        >
          {props.ticket.title}
        </span>
      </span>
      <MetaRow
        ticket={props.ticket}
        now={props.now}
        rowFields={props.rowFields}
        row={props.row}
        hierarchy={props.hierarchy}
      />
    </div>
  )
}

/**
 * 编号：有远端链接时是复制按钮，点击只复制链接、不打开详情；没有链接时退回普通文字，
 * 点击继续冒泡到卡片打开详情。复制成功后按钮文字短暂变成「已复制」，隐藏的
 * `role="status"` 同时播报结果，两秒后由 `useCopyLink` 复原。
 */
function TicketRef(props: {
  readonly ticket: TicketSnapshot
  readonly display: { readonly text: string; readonly full?: string }
  readonly copy: CopyState
  readonly onCopy: () => void
}): React.ReactElement {
  const t = useMessages()
  const url = props.ticket.url

  if (url === undefined) {
    return (
      <span
        data-testid="ticket-ref"
        style={NUMBER_BADGE_STYLE}
        {...(props.display.full === undefined ? {} : { title: props.display.full })}
      >
        {props.display.text}
      </span>
    )
  }

  const copied = props.copy.status === 'copied'
  return (
    <>
      <button
        type="button"
        data-testid="ticket-ref"
        data-ref={props.ticket.ref}
        // 复制成功时保持成功色，不在悬停时被链接色盖掉。
        data-hover={copied ? undefined : 'ref'}
        // 可见文字变成「已复制」时，可访问名称也必须包含它，避免 label-in-name 不一致。
        aria-label={
          copied
            ? t('tickets.refCopiedNotice', { ref: props.ticket.ref })
            : t('tickets.refCopyLabel', { ref: props.ticket.ref })
        }
        title={copied ? t('common.copied') : t('tickets.refCopyHint', { url })}
        style={copied ? { ...REF_COPY_BUTTON_STYLE, color: COLORS.success } : REF_COPY_BUTTON_STYLE}
        onClick={(event) => {
          // 复制编号不是打开详情：点击只停在这里。
          event.stopPropagation()
          props.onCopy()
        }}
      >
        {copied ? t('common.copied') : props.display.text}
      </button>
      {/*
        live region 必须从挂载起就存在；与内容一起插入的 `role="status"` 通常不会被读屏播报。
        复制结果只改文本，区域本身一直留在 DOM 里。
      */}
      <span role="status" data-testid="ticket-ref-copied" style={VISUALLY_HIDDEN_STYLE}>
        {copied ? t('tickets.refCopiedNotice', { ref: props.ticket.ref }) : ''}
      </span>
    </>
  )
}

/** 折叠控件：原生按钮，可 Tab 到达并用 Enter / Space 操作。 */
function CollapseControl(props: {
  readonly row: TicketTreeRow
  readonly onToggle: () => void
}): React.ReactElement {
  const t = useMessages()
  if (!props.row.hasChildren) return (
      <span data-testid="ticket-collapse-spacer" aria-hidden="true" style={COLLAPSE_SPACER_STYLE} />
    )

  const label = props.row.expanded ? t('tickets.collapse') : t('tickets.expand')
  return (
    <button
      type="button"
      data-testid="ticket-collapse"
      data-ref={props.row.ticket.ref}
      data-expanded={props.row.expanded ? 'true' : 'false'}
      aria-expanded={props.row.expanded}
      aria-label={label}
      title={label}
      style={COLLAPSE_BUTTON_STYLE}
      onClick={(event) => {
        // 折叠不打开详情：点击只停在这里。
        event.stopPropagation()
        props.onToggle()
      }}
    >
      {props.row.expanded ? '▾' : '▸'}
    </button>
  )
}

/** 右列：技能动作在上，建 worktree 在下；窄面板里不挤压标题。 */
const ACTION_COLUMN_STYLE: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-end',
  gap: 4,
  flex: 'none',
}

function MetaRow(props: {
  readonly ticket: TicketSnapshot
  readonly now: number
  readonly rowFields: RowFields
  readonly row: TicketTreeRow
  readonly hierarchy: boolean
}): React.ReactElement {
  const t = useMessages()
  const { ticket } = props
  const extra = ticket.labels.filter((label) => label !== ticket.category)
  const { shown, hidden } = pickRowLabels(extra, MAX_EXTRA_LABELS)
  const parent = ticket.parent
  const parentDisplay = parent === undefined ? undefined : clipRef(parent)
  const assigneesShown = props.rowFields.showAssignees && ticket.assignees.length > 0
  const authorShown = props.rowFields.showAuthor && ticket.author !== null
  // 只有两组同时出现时才需要角色词；单组没有歧义，保持轻量。
  const labeledRoles = assigneesShown && authorShown

  return (
    <span style={CARD_META_STYLE}>
      <span style={STATUS_BADGES[ticket.status]}>
        <span style={STATUS_DOT_STYLE} />
        {t(STATUS_LABEL_KEYS[ticket.status])}
      </span>
      {ticket.category === null ? null : (
        <span style={CATEGORY_BADGES[ticket.category]}>{ticket.category}</span>
      )}
      {props.hierarchy && props.row.hasChildren ? (
        <span data-testid="ticket-children" style={LABEL_BADGE_STYLE}>
          {t('tickets.childCount', { count: props.row.descendantCount })}
        </span>
      ) : null}
      {props.hierarchy && props.row.parentOutsideView && parentDisplay !== undefined ? (
        <span
          data-testid="ticket-parent"
          style={PARENT_BADGE_STYLE}
          title={`${parentDisplay.full ?? parentDisplay.text} · ${t('tickets.parentOutsideHint')}`}
        >
          {t('tickets.parentOutside', { parent: parentDisplay.text })}
        </span>
      ) : null}
      {shown.map((label) => (
        <span key={label} data-testid="ticket-label" style={LABEL_BADGE_STYLE}>
          {label}
        </span>
      ))}
      {hidden > 0 ? (
        <span data-testid="ticket-label-more" style={LABEL_BADGE_STYLE}>
          +{String(hidden)}
        </span>
      ) : null}
      {assigneesShown ? (
        <AssigneeMeta assignees={ticket.assignees} showRole={labeledRoles} />
      ) : null}
      {authorShown && ticket.author !== null ? (
        <AuthorMeta author={ticket.author} showRole={labeledRoles} />
      ) : null}
      <TimeMeta
        createdAt={ticket.createdAt}
        updatedAt={ticket.updatedAt}
        now={props.now}
        fields={props.rowFields}
        authorShown={authorShown}
      />
    </span>
  )
}

/** 分配人区：头像 + 名字，最多两个，其余折成 `+N`；与创建人同时出现时加角色词。 */
function AssigneeMeta(props: {
  readonly assignees: readonly TicketAuthor[]
  readonly showRole: boolean
}): React.ReactElement {
  const t = useMessages()
  const separator = t('tickets.row.assigneesSeparator')
  const all = props.assignees.map((user) => authorName(user)).join(separator)
  const shown = props.assignees.slice(0, MAX_ROW_ASSIGNEES)
  const hidden = props.assignees.length - shown.length

  return (
    <span
      role="group"
      data-testid="ticket-assignees"
      aria-label={t('tickets.row.assigneesLabel', { names: all })}
      style={ASSIGNEE_GROUP_STYLE}
    >
      {props.showRole ? (
        <span data-testid="ticket-assignee-role" aria-hidden="true" style={PERSON_ROLE_STYLE}>
          {t('tickets.row.assignees')}
        </span>
      ) : null}
      {shown.map((user) => (
        <span key={user.login} style={PERSON_STYLE}>
          <UserAvatar user={user} role="assignee" size={16} testId="ticket-assignee-avatar" />
          <span data-testid="ticket-assignee" style={PERSON_NAME_STYLE}>
            {authorName(user)}
          </span>
        </span>
      ))}
      {hidden > 0 ? (
        <span data-testid="ticket-assignee-more" style={ASSIGNEE_MORE_STYLE}>
          +{String(hidden)}
        </span>
      ) : null}
    </span>
  )
}

/** 创建人区：头像 + 名字；与分配人同时出现时加角色词。 */
function AuthorMeta(props: {
  readonly author: TicketAuthor
  readonly showRole: boolean
}): React.ReactElement {
  const t = useMessages()
  const { author } = props
  const name = authorName(author)

  return (
    <span data-testid="ticket-author-group" style={AUTHOR_GROUP_STYLE}>
      {props.showRole ? (
        <span data-testid="ticket-author-role" aria-hidden="true" style={PERSON_ROLE_STYLE}>
          {t('tickets.row.author')}
        </span>
      ) : null}
      <span style={PERSON_STYLE}>
        <UserAvatar user={author} role="creator" size={16} testId="ticket-avatar" />
        <span data-testid="ticket-author" style={PERSON_NAME_STYLE}>
          {name}
        </span>
      </span>
    </span>
  )
}

/**
 * 行内时间区：创建与更新两段各自受开关控制，都关掉或都解析失败时不渲染。
 * 创建人就在同一行且只显示创建时间时，保持加入开关前的裸相对时间；
 * 与更新时间同排、创建人被藏起来或这一行没有创建人时，加「创建」前缀点明含义。
 * 任一时间无法解析时省略对应段。
 */
function TimeMeta(props: {
  readonly createdAt: string
  readonly updatedAt: string
  readonly now: number
  readonly fields: RowFields
  /** 这一行当前是否真的渲染了创建人。 */
  readonly authorShown: boolean
}): React.ReactElement | null {
  const t = useMessages()
  const createdAge = props.fields.showCreatedAt
    ? formatRelativeTime(props.createdAt, props.now, t)
    : ''
  const updatedAge = props.fields.showUpdatedAt
    ? formatRelativeTime(props.updatedAt, props.now, t)
    : ''
  const segments: string[] = []

  if (createdAge.length > 0) {
    const bare = !props.fields.showUpdatedAt && props.authorShown
    segments.push(bare ? createdAge : t('tickets.row.created', { age: createdAge }))
  }
  if (updatedAge.length > 0) segments.push(t('tickets.row.updated', { age: updatedAge }))
  if (segments.length === 0) return null

  return (
    <span data-testid="ticket-age" style={ROW_AGE_STYLE}>
      {segments.join(t('tickets.row.timeSeparator'))}
    </span>
  )
}

/**
 * 从分类之外的标签里挑出行内要显示的几个：状态标签先占位，其余按后端顺序补到上限。
 * 显示的标签仍按后端返回的顺序排列；上限与 `+N` 的收敛规则不变，只是被折掉的不会是状态标签。
 * @param labels - 分类之外的标签，保持后端返回的顺序。
 * @param limit - 行内最多显示几个标签。
 * @returns 要显示的标签（仍按后端顺序）与折叠掉的个数。
 */
function pickRowLabels(
  labels: readonly string[],
  limit: number,
): { readonly shown: readonly string[]; readonly hidden: number } {
  const isTriageLabel = (label: string): boolean => TRIAGE_LABELS.includes(label)
  const chosen = new Set<number>()
  // 两轮：先给状态标签占位，再用其余标签补齐剩下的位置。
  const fill = (accept: (label: string) => boolean): void => {
    for (const [index, label] of labels.entries()) {
      if (chosen.size >= limit) return
      if (accept(label)) chosen.add(index)
    }
  }
  fill(isTriageLabel)
  fill((label) => !isTriageLabel(label))

  const shown = labels.filter((_, index) => chosen.has(index))
  return { shown, hidden: labels.length - shown.length }
}

function refDisplay(ticket: TicketSnapshot): { readonly text: string; readonly full?: string } {
  if (ticket.number !== null) return { text: `#${String(ticket.number)}` }
  return clipRef(ticket.ref)
}

/** 过长的引用从中间截断，完整值放在 `full` 里供悬停显示。 */
function clipRef(ref: string): { readonly text: string; readonly full?: string } {
  if (ref.length <= REF_DISPLAY_LIMIT) return { text: ref }

  const head = Math.ceil((REF_DISPLAY_LIMIT - 1) / 2)
  const tail = REF_DISPLAY_LIMIT - 1 - head
  return {
    text: `${ref.slice(0, head)}…${ref.slice(ref.length - tail)}`,
    full: ref,
  }
}
