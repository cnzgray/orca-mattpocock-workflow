/**
 * 工单列表的关键词搜索：列表头的放大镜点开后，整组控件换成搜索输入壳（搜索模式）。
 * 输入壳就在控件组的位置，行高不变、列表不移动，也不覆盖第一条工单。
 * 关闭（点外部或 Esc）恢复控件并清空关键词；⌘F / Ctrl+F 直接打开并聚焦。
 * 搜索只过滤已加载窗口，不发起任何请求，也不写视图偏好。
 */
import * as React from 'react'

import { CloseIcon, SearchIcon } from './icons.tsx'
import { useMessages } from './i18n.ts'
import {
  SEARCH_CLEAR_STYLE,
  SEARCH_ICON_STYLE,
  SEARCH_INLINE_STYLE,
  SEARCH_INPUT_STYLE,
  SEARCH_TRIGGER_STYLE,
  SEARCH_WRAPPER_STYLE,
  SEARCH_WRAP_FOCUSED_STYLE,
  SEARCH_WRAP_STYLE,
} from './ticket-search-styles.ts'

/** 搜索框依赖。 */
export interface TicketSearchProps {
  /** 当前输入；空白表示不过滤。 */
  readonly keyword: string
  /** 输入变化；清除按钮也走这里。 */
  readonly onKeyword: (keyword: string) => void
  /** 当前工作区；切换后收起搜索模式。 */
  readonly workspaceRoot: string | undefined
  /** 是否处于搜索模式；打开时列表头控件组整体换成输入壳。 */
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}

/**
 * 列表头的搜索入口与输入壳。
 * @param props - 关键词、修改回调、工作区与开关状态。
 * @returns 收起时是放大镜按钮，打开后换成输入壳。
 */
export function TicketSearch(props: TicketSearchProps): React.ReactElement {
  const t = useMessages()
  const [focused, setFocused] = React.useState(false)
  const wrapper = React.useRef<HTMLDivElement>(null)
  const trigger = React.useRef<HTMLButtonElement>(null)
  const input = React.useRef<HTMLInputElement>(null)
  // 关闭后把焦点还给放大镜：按钮在收起那一刻才重新出现。
  const returnFocus = React.useRef(false)

  // 关闭就是退出搜索：不清词的话，列表会被一个看不见的关键词继续过滤。
  const close = React.useCallback(() => {
    props.onKeyword('')
    returnFocus.current = true
    props.onOpenChange(false)
  }, [props.onKeyword, props.onOpenChange])

  // 打开时聚焦并选中已有词，键盘操作可以直接改写。
  React.useEffect(() => {
    if (!props.open) return
    const element = input.current
    element?.focus()
    element?.select()
  }, [props.open])

  // 按钮随收起重新挂载，等它出现后再还焦点。
  React.useEffect(() => {
    if (props.open || !returnFocus.current) return
    returnFocus.current = false
    trigger.current?.focus()
  }, [props.open])

  // 换工作区时退出搜索模式；关键词由列表视图清空。
  React.useEffect(() => {
    props.onOpenChange(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.workspaceRoot])

  // 搜索模式没有遮罩：点输入壳外收起，Esc 收起并把焦点还给放大镜。
  React.useEffect(() => {
    if (!props.open) return undefined
    const onPointerDown = (event: PointerEvent): void => {
      if (wrapper.current?.contains(event.target as Node) === true) return
      close()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || event.key !== 'Escape') return
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      event.preventDefault()
      close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [props.open, close])

  // ⌘F / Ctrl+F 从任何焦点位置进入搜索模式；已打开时只把焦点送回输入框。
  const openRef = React.useRef(props.onOpenChange)
  openRef.current = props.onOpenChange
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey || event.shiftKey) return
      if (!event.metaKey && !event.ctrlKey) return
      if (event.key.toLowerCase() !== 'f') return
      event.preventDefault()
      openRef.current(true)
      const element = input.current
      element?.focus()
      element?.select()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [])

  return (
    <div ref={wrapper} style={props.open ? SEARCH_INLINE_STYLE : SEARCH_WRAPPER_STYLE}>
      {props.open ? (
        <div
          style={{ ...SEARCH_WRAP_STYLE, ...(focused ? SEARCH_WRAP_FOCUSED_STYLE : undefined) }}
        >
          <span style={SEARCH_ICON_STYLE}>
            <SearchIcon />
          </span>
          <input
            ref={input}
            type="text"
            role="searchbox"
            data-testid="ticket-search"
            aria-label={t('tickets.search.label')}
            placeholder={t('tickets.search.placeholder')}
            value={props.keyword}
            onChange={(event) => {
              props.onKeyword(event.target.value)
            }}
            onFocus={() => {
              setFocused(true)
            }}
            onBlur={() => {
              setFocused(false)
            }}
            style={SEARCH_INPUT_STYLE}
          />
          {props.keyword === '' ? null : (
            <button
              type="button"
              data-testid="ticket-search-clear"
              aria-label={t('tickets.search.clear')}
              title={t('tickets.search.clear')}
              data-hover="soft"
              onClick={() => {
                props.onKeyword('')
                input.current?.focus()
              }}
              style={SEARCH_CLEAR_STYLE}
            >
              <CloseIcon />
            </button>
          )}
        </div>
      ) : (
        <button
          ref={trigger}
          type="button"
          data-testid="ticket-search-trigger"
          data-hover="soft"
          aria-label={t('tickets.search.label')}
          title={t('tickets.search.label')}
          onClick={() => {
            props.onOpenChange(true)
          }}
          style={SEARCH_TRIGGER_STYLE}
        >
          <SearchIcon />
        </button>
      )}
    </div>
  )
}
