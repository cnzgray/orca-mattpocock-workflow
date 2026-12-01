/**
 * 列表布局切换：平铺 / 父子两个图标分段，放进「已加载」行的视图控件组，
 * 与「行内显示」入口共用同一段外框。
 *
 * 父子能力为无时按钮不可用，但保留为可聚焦的原生按钮：悬停与读屏都能听到原因。
 */
import * as React from 'react'

import type { HierarchyAvailability } from './hierarchy-text.ts'
import { FlatListIcon, HierarchyIcon } from './icons.tsx'
import { useMessages } from './i18n.ts'
import { SegmentedButton } from './segmented-control.tsx'
import type { TicketLayout } from './ticket-tree.ts'

/** 布局切换依赖。 */
export interface LayoutToggleProps {
  /** 用户偏好里的布局；不可用时仍显示为选中。 */
  readonly layout: TicketLayout
  readonly hierarchy: HierarchyAvailability
  readonly onLayout: (layout: TicketLayout) => void
}

/** 平铺与父子的图标分段；分组容器由视图控件组提供。 */
export function LayoutToggle(props: LayoutToggleProps): React.ReactElement {
  const t = useMessages()

  return (
    <>
      <SegmentedButton
        testId="layout-flat"
        pressed={props.layout === 'flat'}
        label={t('tickets.layout.flatHint')}
        onClick={() => {
          props.onLayout('flat')
        }}
      >
        <FlatListIcon />
      </SegmentedButton>
      <SegmentedButton
        testId="layout-hierarchy"
        pressed={props.layout === 'hierarchy'}
        label={props.hierarchy.hint}
        disabled={!props.hierarchy.available}
        onClick={() => {
          props.onLayout('hierarchy')
        }}
      >
        <HierarchyIcon />
      </SegmentedButton>
    </>
  )
}
