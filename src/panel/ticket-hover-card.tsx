/**
 * 列表行的悬停卡：补上行内被折叠或省略的完整信息。
 *
 * 只消费列表快照，不发任何请求；正文摘要与评论数这类详情字段留给后续的数据层。
 * 卡片是视觉预览，不进入 Tab 顺序也不抢焦点：完整内容仍由 Enter 打开的详情负责。
 * 通过 portal 挂到面板的 body 上，`position: fixed` 不会被列表滚动容器裁掉。
 */
import * as React from 'react'
import { createPortal } from 'react-dom'

import type { TicketAuthor, TicketSnapshot } from '../protocol/tracker.ts'
import { authorName } from './author-text.ts'
import type { HoverAnchor, HoverCardPlacement } from './hover-card-position.ts'
import { placeHoverCard } from './hover-card-position.ts'
import { useMessages, type Translate } from './i18n.ts'
import { formatRelativeTime } from './relative-time.ts'
import {
  CATEGORY_BADGES,
  STATUS_BADGES,
  STATUS_DOT_STYLE,
} from './task-panel-styles.ts'
import {
  HOVER_CARD_FOOTER_STYLE,
  HOVER_CARD_GRID_STYLE,
  HOVER_CARD_HEADER_STYLE,
  HOVER_CARD_LABEL_STYLE,
  HOVER_CARD_LABELS_STYLE,
  HOVER_CARD_LOGIN_STYLE,
  HOVER_CARD_PEOPLE_STYLE,
  HOVER_CARD_PERSON_NAME_STYLE,
  HOVER_CARD_PERSON_STYLE,
  HOVER_CARD_REF_STYLE,
  HOVER_CARD_STYLE,
  HOVER_CARD_TITLE_STYLE,
  HOVER_CARD_VALUE_STYLE,
  HOVER_CARD_EXCERPT_STYLE,
  LABEL_BADGE_STYLE,
} from './ticket-row-styles.ts'
import type { TicketTreeRow } from './ticket-tree.ts'
import { formatTime } from './ticket-timeline.tsx'
import { STATUS_LABEL_KEYS } from './ticket-visuals.tsx'
import { UserAvatar } from './user-avatar.tsx'

/** 悬停卡依赖。 */
export interface TicketHoverCardProps {
  readonly ticket: TicketSnapshot
  /** 当前列表行：用来判断父级是否也在列表里。 */
  readonly rows: readonly TicketTreeRow[]
  /** 锚定行的视口矩形。 */
  readonly anchor: HoverAnchor
  /** 当前时间（毫秒），用于相对时间。 */
  readonly now: number
  readonly onPointerEnter: () => void
  readonly onPointerLeave: () => void
}

/**
 * 渲染一张工单的悬停卡。
 * @param props - 工单、行集合、锚点与指针进出回调。
 * @returns 挂载在面板 body 上的固定定位卡片。
 */
export function TicketHoverCard(props: TicketHoverCardProps): React.ReactPortal {
  const t = useMessages()
  const cardRef = React.useRef<HTMLDivElement>(null)
  const [position, setPosition] = React.useState<HoverCardPlacement | null>(null)

  React.useLayoutEffect(() => {
    const card = cardRef.current
    if (card === null) return
    const rect = card.getBoundingClientRect()
    setPosition(
      placeHoverCard(
        props.anchor,
        { width: rect.width, height: rect.height },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    )
  }, [props.anchor, props.ticket.ref, props.ticket.updatedAt])

  const { ticket } = props
  const extraLabels = ticket.labels.filter((label) => label !== ticket.category)
  const parent = ticket.parent
  const parentOutside =
    parent !== undefined && !props.rows.some((row) => row.ticket.ref === parent)

  return createPortal(
    <div
      ref={cardRef}
      data-testid="ticket-hover-card"
      aria-hidden="true"
      style={{
        ...HOVER_CARD_STYLE,
        top: position?.top ?? 0,
        left: position?.left ?? 0,
        visibility: position === null ? 'hidden' : 'visible',
      }}
      onPointerEnter={props.onPointerEnter}
      onPointerLeave={props.onPointerLeave}
    >
      <div style={HOVER_CARD_HEADER_STYLE}>
        <span data-testid="hover-ref" style={HOVER_CARD_REF_STYLE}>
          {ticket.number === null ? ticket.ref : `#${String(ticket.number)}`}
        </span>
        <span style={STATUS_BADGES[ticket.status]}>
          <span style={STATUS_DOT_STYLE} />
          {t(STATUS_LABEL_KEYS[ticket.status])}
        </span>
        {ticket.category === null ? null : (
          <span style={CATEGORY_BADGES[ticket.category]}>{ticket.category}</span>
        )}
      </div>
      <div style={HOVER_CARD_TITLE_STYLE}>{ticket.title}</div>
      {ticket.excerpt === undefined ? null : (
        <div data-testid="hover-excerpt" style={HOVER_CARD_EXCERPT_STYLE}>
          {ticket.excerpt}
        </div>
      )}
      <div style={HOVER_CARD_GRID_STYLE}>
        {extraLabels.length === 0 ? null : (
          <>
            <span style={HOVER_CARD_LABEL_STYLE}>{t('tickets.hover.labels')}</span>
            <span style={HOVER_CARD_LABELS_STYLE}>
              {extraLabels.map((label) => (
                <span key={label} data-testid="hover-label" style={LABEL_BADGE_STYLE}>
                  {label}
                </span>
              ))}
            </span>
          </>
        )}
        {ticket.author === null ? null : (
          <>
            <span style={HOVER_CARD_LABEL_STYLE}>{t('tickets.row.author')}</span>
            <span style={HOVER_CARD_VALUE_STYLE}>
              <PersonChip user={ticket.author} role="creator" testId="hover-author-avatar" />
            </span>
          </>
        )}
        {ticket.assignees.length === 0 ? null : (
          <>
            <span style={HOVER_CARD_LABEL_STYLE}>{t('tickets.row.assignees')}</span>
            <span style={HOVER_CARD_PEOPLE_STYLE}>
              {ticket.assignees.map((user) => (
                <PersonChip
                  key={user.login}
                  user={user}
                  role="assignee"
                  testId="hover-assignee-avatar"
                />
              ))}
            </span>
          </>
        )}
        <span style={HOVER_CARD_LABEL_STYLE}>{t('tickets.hover.created')}</span>
        <span style={HOVER_CARD_VALUE_STYLE}>{timeText(ticket.createdAt, props.now, t)}</span>
        <span style={HOVER_CARD_LABEL_STYLE}>{t('tickets.hover.updated')}</span>
        <span style={HOVER_CARD_VALUE_STYLE}>{timeText(ticket.updatedAt, props.now, t)}</span>
        {ticket.commentCount === undefined || ticket.commentCount === 0 ? null : (
          <>
            <span style={HOVER_CARD_LABEL_STYLE}>{t('tickets.hover.commentsLabel')}</span>
            <span data-testid="hover-comments" style={HOVER_CARD_VALUE_STYLE}>
              {String(ticket.commentCount)}
            </span>
          </>
        )}
        {ticket.openBlockers === 0 ? null : (
          <>
            <span style={HOVER_CARD_LABEL_STYLE}>{t('tickets.hover.blockedLabel')}</span>
            <span style={HOVER_CARD_VALUE_STYLE}>
              {ticket.blockedBy === undefined || ticket.blockedBy.length === 0
                ? t('tickets.hover.blocked', { count: ticket.openBlockers })
                : t('tickets.hover.blockedRefs', {
                    count: ticket.openBlockers,
                    refs: ticket.blockedBy.join(t('tickets.row.assigneesSeparator')),
                  })}
            </span>
          </>
        )}
        {parent === undefined ? null : (
          <>
            <span style={HOVER_CARD_LABEL_STYLE}>{t('tickets.hover.parentLabel')}</span>
            <span style={HOVER_CARD_VALUE_STYLE}>
              {parentOutside ? t('tickets.hover.parentOutside', { parent }) : parent}
            </span>
          </>
        )}
      </div>
      <div style={HOVER_CARD_FOOTER_STYLE}>{t('tickets.hover.openHint')}</div>
    </div>,
    document.body,
  )
}

/** 一个人的头像、展示名与登录名；没有展示名时名字本身就是登录名。 */
function PersonChip(props: {
  readonly user: TicketAuthor
  readonly role: 'creator' | 'assignee'
  readonly testId: string
}): React.ReactElement {
  return (
    <span style={HOVER_CARD_PERSON_STYLE}>
      <UserAvatar user={props.user} role={props.role} size={16} testId={props.testId} />
      <span style={HOVER_CARD_PERSON_NAME_STYLE}>{authorName(props.user)}</span>
      {props.user.displayName === null ? null : (
        <span style={HOVER_CARD_LOGIN_STYLE}>@{props.user.login}</span>
      )}
    </span>
  )
}

/** 绝对时刻加相对时间；相对时间解析失败时只留绝对时刻。 */
function timeText(value: string, now: number, t: Translate): string {
  const age = formatRelativeTime(value, now, t)
  const absolute = formatTime(value)
  return age === '' ? absolute : `${absolute}${t('tickets.row.timeSeparator')}${age}`
}
