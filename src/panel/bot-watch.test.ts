// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { watchBot } from './bot-watch.ts'

it('checks at 3 s, suspends while hidden, and rechecks immediately on return', async () => {
  vi.useFakeTimers()
  const check = vi.fn(async () => {})
  let hidden = false
  const visibility = vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  const stop = watchBot(check)
  try {
    await vi.advanceTimersByTimeAsync(3000)
    expect(check).toHaveBeenCalledWith(false)
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(9000)
    expect(check).toHaveBeenCalledTimes(1)
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    expect(check).toHaveBeenLastCalledWith(true)
  } finally {
    stop()
    visibility.mockRestore()
    vi.useRealTimers()
  }
})
