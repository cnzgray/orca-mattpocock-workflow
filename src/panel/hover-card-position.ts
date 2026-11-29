/**
 * 悬停卡定位：纯函数，不读 DOM。锚点是行的视口矩形，卡片尺寸是渲染后的实测值。
 *
 * 默认贴行下方；下方放不下就翻到上方；两边都放不下时贴住上边距，内容由
 * `max-height` 自己滚动。水平方向按视口左右边距夹紧，窄面板里不会伸出边界。
 */

/** 视口里的一个矩形；只取定位需要的四边。 */
export interface HoverAnchor {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

/** 卡片与视口的尺寸。 */
export interface HoverCardSize {
  readonly width: number
  readonly height: number
}

/** 定位结果：fixed 定位的 top/left 与最终方向。 */
export interface HoverCardPlacement {
  readonly top: number
  readonly left: number
  readonly side: 'above' | 'below'
}

/** 卡片与锚点之间的间距。 */
export const HOVER_CARD_GAP = 6

/** 卡片与视口边缘的最小留白。 */
export const HOVER_CARD_MARGIN = 8

/**
 * 计算卡片位置。
 * @param anchor - 锚定行的视口矩形。
 * @param card - 卡片实测尺寸。
 * @param viewport - 视口尺寸。
 * @returns 固定定位坐标与展开方向。
 */
export function placeHoverCard(
  anchor: HoverAnchor,
  card: HoverCardSize,
  viewport: HoverCardSize,
): HoverCardPlacement {
  const belowTop = anchor.top + anchor.height + HOVER_CARD_GAP
  const aboveTop = anchor.top - HOVER_CARD_GAP - card.height
  const bottomLimit = viewport.height - HOVER_CARD_MARGIN

  let top: number
  let side: 'above' | 'below'
  if (belowTop + card.height <= bottomLimit) {
    top = belowTop
    side = 'below'
  } else if (aboveTop >= HOVER_CARD_MARGIN) {
    top = aboveTop
    side = 'above'
  } else {
    // 视口比卡片还矮：优先贴住上边距，内容由 max-height 滚动。
    top = HOVER_CARD_MARGIN
    side = 'below'
  }

  const maxLeft = viewport.width - HOVER_CARD_MARGIN - card.width
  const left =
    maxLeft <= HOVER_CARD_MARGIN
      ? HOVER_CARD_MARGIN
      : Math.max(HOVER_CARD_MARGIN, Math.min(anchor.left, maxLeft))

  return { top, left, side }
}
