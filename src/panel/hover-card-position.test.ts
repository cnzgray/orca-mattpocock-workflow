import { describe, expect, it } from 'vitest'

import {
  HOVER_CARD_GAP,
  HOVER_CARD_MARGIN,
  placeHoverCard,
} from './hover-card-position.ts'

const VIEWPORT = { width: 800, height: 600 }
const CARD = { width: 360, height: 200 }

describe('悬停卡定位', () => {
  it('下方放得下时贴在锚点下方', () => {
    expect(
      placeHoverCard({ top: 100, left: 40, width: 300, height: 40 }, CARD, VIEWPORT),
    ).toEqual({
      top: 100 + 40 + HOVER_CARD_GAP,
      left: 40,
      side: 'below',
    })
  })

  it('下方放不下时翻到上方', () => {
    expect(
      placeHoverCard({ top: 480, left: 40, width: 300, height: 40 }, CARD, VIEWPORT),
    ).toEqual({
      top: 480 - HOVER_CARD_GAP - CARD.height,
      left: 40,
      side: 'above',
    })
  })

  it('上下都放不下时贴住上边距，由 max-height 滚动', () => {
    expect(
      placeHoverCard(
        { top: 100, left: 40, width: 300, height: 40 },
        { width: 360, height: 700 },
        VIEWPORT,
      ),
    ).toEqual({
      top: HOVER_CARD_MARGIN,
      left: 40,
      side: 'below',
    })
  })

  it('右侧放不下时向左夹紧', () => {
    expect(
      placeHoverCard({ top: 100, left: 700, width: 80, height: 40 }, CARD, VIEWPORT),
    ).toEqual({
      top: 100 + 40 + HOVER_CARD_GAP,
      left: VIEWPORT.width - HOVER_CARD_MARGIN - CARD.width,
      side: 'below',
    })
  })

  it('视口比卡片还窄时从左边距开始', () => {
    expect(
      placeHoverCard(
        { top: 20, left: 0, width: 10, height: 10 },
        { width: 400, height: 200 },
        { width: 320, height: 600 },
      ),
    ).toEqual({
      top: 20 + 10 + HOVER_CARD_GAP,
      left: HOVER_CARD_MARGIN,
      side: 'below',
    })
  })
})
