/**
 * 外链打开：面板跑在 `sandbox="allow-scripts"` 的 iframe 里，普通
 * `<a target="_blank">` 会被宿主拦下，点了打不开。点击 http(s)/mailto 链接时
 * 走 worker 的 `link.open`：
 * - 默认点击：在 Orca 当前工作区新建浏览器标签页；
 * - 按住 Orca 的修饰键（macOS Shift+Cmd，其他平台 Shift+Ctrl）或鼠标中键：外部浏览器；
 * - mailto 链接始终交给外部默认邮件客户端。
 *
 * 这与 Orca 自己打开 Markdown 链接的规则一致（Orca 需要开启“在应用内打开链接”，
 * 插件不再依赖该全局设置）。相对地址保留浏览器默认行为。
 */
import * as React from 'react'
import { createPortal } from 'react-dom'

import type { LinkOpenDestination } from '../protocol/link-open.ts'
import { readFrame } from './host.ts'
import { COLORS } from './task-panel-styles.ts'
import { requestOpenLink } from './transport.ts'

/** 面板接管的协议：http(s) 与 mailto。相对地址留给浏览器默认行为。 */
const EXTERNAL_PROTOCOL = /^(https?:|mailto:)/i

/** http(s) 才能在 Orca 浏览器标签页里打开；mailto 只给外部打开。 */
const HTTP_PROTOCOL = /^https?:/i

/**
 * 当前平台是否为 macOS。
 * @returns macOS 返回 true；测试/非浏览器环境尽量按 UA 判断。
 */
function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  const platform =
    (navigator as Navigator & { readonly userAgentData?: { readonly platform?: string } })
      .userAgentData?.platform ?? navigator.platform
  return /mac/i.test(platform)
}

/**
 * 这次点击是否要求外部浏览器，规则与 Orca 一致：
 * macOS 是 Shift+Cmd，其他平台是 Shift+Ctrl。
 * @param event - 点击事件的修饰键状态。
 * @param mac - 是否 macOS。
 * @returns 是则外部浏览器，否则交给 Orca 标签页。
 */
export function isExternalShortcut(
  event: Pick<MouseEvent, 'shiftKey' | 'metaKey' | 'ctrlKey'>,
  mac: boolean,
): boolean {
  return event.shiftKey && (mac ? event.metaKey : event.ctrlKey)
}

/**
 * 一次普通点击的打开目标。
 * @param href - 链接地址。
 * @param event - 点击事件。
 * @returns `orca` 或 `external`。
 */
function clickDestination(href: string, event: MouseEvent): LinkOpenDestination {
  if (!HTTP_PROTOCOL.test(href)) return 'external'
  return isExternalShortcut(event, isMacPlatform()) ? 'external' : 'orca'
}

interface LinkError {
  readonly message: string
  readonly x: number
  readonly y: number
}

/** 外链锚点：保留链接语义与右键菜单，点击时交给 worker 打开。 */
export function ExternalLink(
  props: React.AnchorHTMLAttributes<HTMLAnchorElement> & { readonly href: string },
): React.ReactElement {
  const { onClick, onAuxClick, href, children, ...rest } = props
  const anchorRef = React.useRef<HTMLAnchorElement>(null)
  const pendingRef = React.useRef(false)
  const [failure, setFailure] = React.useState<LinkError | null>(null)

  React.useEffect(() => {
    if (failure === null) return undefined
    const dismiss = (): void => {
      setFailure(null)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setFailure(null)
      anchorRef.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [failure])

  const open = (destination: LinkOpenDestination, event: MouseEvent): void => {
    if (pendingRef.current) return
    pendingRef.current = true
    const point = clickPoint(event)
    void requestOpenLink(href, destination)
      .then((result) => {
        if (!result.ok) {
          setFailure({ message: result.error.message, x: point.x, y: point.y })
        }
      })
      .finally(() => {
        pendingRef.current = false
      })
  }

  return (
    <React.Fragment>
      <a
        {...rest}
        ref={anchorRef}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => {
          onClick?.(event)
          if (event.defaultPrevented || !EXTERNAL_PROTOCOL.test(href)) return
          const bridge = readFrame()?.plugin
          if (bridge === undefined || typeof bridge.request !== 'function') return
          event.preventDefault()
          open(clickDestination(href, event.nativeEvent), event.nativeEvent)
        }}
        onAuxClick={(event) => {
          onAuxClick?.(event)
          if (event.defaultPrevented || event.button !== 1 || !HTTP_PROTOCOL.test(href)) return
          const bridge = readFrame()?.plugin
          if (bridge === undefined || typeof bridge.request !== 'function') return
          event.preventDefault()
          open('external', event.nativeEvent)
        }}
      >
        {children}
      </a>
      {failure === null || typeof document === 'undefined'
        ? null
        : createPortal(
            <div
              role="alert"
              data-testid="link-open-error"
              style={{ ...NOTICE_STYLE, ...noticePlacement(failure.x, failure.y) }}
            >
              {failure.message}
            </div>,
            document.body,
          )}
    </React.Fragment>
  )
}

/** 点击位置；键盘触发时退到锚点底部。 */
function clickPoint(event: MouseEvent): { readonly x: number; readonly y: number } {
  const target = event.currentTarget
  const rect = target instanceof HTMLElement ? target.getBoundingClientRect() : null
  if (event.detail === 0 || (event.clientX === 0 && event.clientY === 0)) {
    return { x: rect?.left ?? 8, y: (rect?.bottom ?? 0) + 4 }
  }
  return { x: event.clientX, y: event.clientY }
}

const NOTICE_WIDTH = 260
const NOTICE_HEIGHT = 64
const NOTICE_GAP = 4
const VIEWPORT_MARGIN = 8

/** 把错误提示放在点击点附近，并夹在视口内。 */
function noticePlacement(x: number, y: number): React.CSSProperties {
  const viewportWidth = typeof window === 'undefined' ? 1024 : window.innerWidth
  const viewportHeight = typeof window === 'undefined' ? 768 : window.innerHeight
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(x, viewportWidth - NOTICE_WIDTH - VIEWPORT_MARGIN),
  )
  const openAbove = y + NOTICE_HEIGHT + VIEWPORT_MARGIN > viewportHeight
  const top = Math.max(
    VIEWPORT_MARGIN,
    openAbove ? y - NOTICE_HEIGHT - NOTICE_GAP : y + NOTICE_GAP,
  )
  return { left, top }
}

const NOTICE_STYLE: React.CSSProperties = {
  position: 'fixed',
  zIndex: 30,
  maxWidth: NOTICE_WIDTH,
  padding: '6px 8px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  background: 'var(--orca-popover, var(--mwf-surface-raised, Canvas))',
  boxShadow: '0 6px 16px rgba(0, 0, 0, 0.18)',
  color: COLORS.error,
  fontSize: 12,
  lineHeight: 1.4,
  whiteSpace: 'normal',
}
