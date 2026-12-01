/**
 * 关键词搜索的样式：列表头里的放大镜入口；打开后整组控件换成搜索输入壳。
 * 输入壳与行内控件同高，行高不变、列表不移动，也不覆盖第一条工单。
 */
import type { CSSProperties } from 'react'

import { COLORS } from './task-panel-styles.ts'

/** 放大镜入口：独立的凸起图标按钮，和「已加载」行的控件同高。 */
export const SEARCH_TRIGGER_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  height: 26,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  padding: '0 6px',
  color: COLORS.secondary,
  background: COLORS.surfaceRaised,
  cursor: 'pointer',
  font: 'inherit',
}

/** 入口槽：收起时只占一个图标位。 */
export const SEARCH_WRAPPER_STYLE: CSSProperties = {
  display: 'inline-flex',
  flex: 'none',
}

/** 打开时替换整个控件组：固定 260px，窄面板里按行宽收窄。 */
export const SEARCH_INLINE_STYLE: CSSProperties = {
  display: 'inline-flex',
  flex: 'none',
  width: 260,
  maxWidth: '100%',
}

/** 输入壳：与行内 26px 的按钮等高。 */
export const SEARCH_WRAP_STYLE: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  height: 26,
  width: '100%',
  padding: '0 2px 0 6px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  background: COLORS.surfaceRaised,
  minWidth: 0,
  transition: 'border-color 120ms ease',
}

/** 聚焦态：焦点藏在无边框的 input 上，由外层壳表达。 */
export const SEARCH_WRAP_FOCUSED_STYLE: CSSProperties = {
  borderColor: COLORS.accent,
  boxShadow: `0 0 0 1px ${COLORS.accent}`,
}

/** 放大镜：固定在输入壳左侧，不参与收缩。 */
export const SEARCH_ICON_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  color: COLORS.tertiary,
  flex: 'none',
}

/** 输入框：无边框、无焦点外框，焦点态由外层壳表达。 */
export const SEARCH_INPUT_STYLE: CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: COLORS.text,
  font: 'inherit',
  fontSize: 12,
  lineHeight: '18px',
  outline: 'none',
}

/** 清除按钮：只在有关键词时出现，避免空输入时多一个无效果按钮。 */
export const SEARCH_CLEAR_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 16,
  height: 16,
  padding: 0,
  border: 'none',
  borderRadius: 4,
  background: 'transparent',
  color: COLORS.tertiary,
  cursor: 'pointer',
  flex: 'none',
}
