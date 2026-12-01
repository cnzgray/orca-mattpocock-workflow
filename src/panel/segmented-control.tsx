/**
 * 分段控件：一组只改呈现方式的图标分段，共用一段外框、底色与 1px 间隙。
 *
 * 「行内显示」入口与平铺 / 父子布局同属视图偏好，放在同一个分组里；
 * 分段只负责外观与按下 / 展开语义，动作由调用方传入。
 */
import * as React from 'react'

import { COLORS } from './task-panel-styles.ts'

/** 分组容器：外框、底色、内边距与分段间隙都在这里，分段自身不画边框。 */
export function SegmentedGroup(props: {
  /** 读屏用的分组名称。 */
  readonly label: string
  readonly children: React.ReactNode
}): React.ReactElement {
  return (
    <div role="group" aria-label={props.label} style={GROUP_STYLE}>
      {props.children}
    </div>
  )
}

/**
 * 分段的两种状态，二选一：
 * - `pressed`：单选分段是否选中（布局）；
 * - `expanded`：分段是否展开了浮层（行内显示）。
 * 两种状态共用同一套高亮外观。
 */
type SegmentedState =
  | { readonly pressed: boolean; readonly expanded?: never }
  | { readonly expanded: boolean; readonly pressed?: never }

/** 组内一个图标分段。 */
export type SegmentedButtonProps = {
  readonly testId: string
  /** 同时作为可访问名称与悬停说明：图标没有可见文字。 */
  readonly label: string
  /** 不可用时保留焦点与说明，只拦掉点击。 */
  readonly disabled?: boolean
  readonly onClick: () => void
  readonly children: React.ReactNode
  readonly ref?: React.Ref<HTMLButtonElement>
} & SegmentedState

/** 组内一个分段：外观、按下 / 展开语义与禁用态都在这里，调用方只给图标与动作。 */
export function SegmentedButton(props: SegmentedButtonProps): React.ReactElement {
  const disabled = props.disabled === true
  const pressed = 'pressed' in props ? props.pressed : undefined
  const expanded = 'expanded' in props ? props.expanded : undefined
  return (
    <button
      ref={props.ref}
      type="button"
      data-testid={props.testId}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-disabled={disabled ? 'true' : undefined}
      data-disabled={disabled ? 'true' : undefined}
      data-hover={disabled ? undefined : 'soft'}
      title={props.label}
      aria-label={props.label}
      onClick={() => {
        // 不可用时保留焦点与说明，但不触发动作。
        if (!disabled) props.onClick()
      }}
      style={{
        ...SEGMENT_STYLE,
        ...(pressed === true || expanded === true ? ACTIVE_SEGMENT_STYLE : undefined),
        ...(disabled ? DISABLED_SEGMENT_STYLE : undefined),
      }}
    >
      {props.children}
    </button>
  )
}

const GROUP_STYLE: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 1,
  padding: 1,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  background: COLORS.track,
  flex: 'none',
}

const SEGMENT_STYLE: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 26,
  height: 22,
  padding: 0,
  border: 'none',
  borderRadius: 4,
  background: 'transparent',
  color: COLORS.tertiary,
  cursor: 'pointer',
  font: 'inherit',
}

const ACTIVE_SEGMENT_STYLE: React.CSSProperties = {
  color: COLORS.text,
  background: COLORS.surfaceRaised,
  boxShadow: '0 1px 2px rgba(0, 0, 0, 0.12), 0 0 0 0.5px rgba(0, 0, 0, 0.08)',
}

const DISABLED_SEGMENT_STYLE: React.CSSProperties = {
  opacity: 0.45,
  cursor: 'default',
}
