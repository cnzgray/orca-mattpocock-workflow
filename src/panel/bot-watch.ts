/** At most one periodic check in flight, even when a setup query times out. */
export function watchBot(check: (force: boolean) => Promise<void>): () => void {
  let timer: ReturnType<typeof setInterval> | undefined
  let busy = false
  const tick = async (force: boolean) => {
    if (document.hidden || (busy && !force)) return
    busy = true
    try {
      await check(force)
    } finally {
      busy = false
    }
  }
  const onFocus = () => { void tick(true) }
  const schedule = () => {
    clearInterval(timer)
    if (!document.hidden) timer = setInterval(() => void tick(false), 3000)
  }
  const onVisibility = () => {
    schedule()
    onFocus()
  }
  window.addEventListener('focus', onFocus)
  document.addEventListener('visibilitychange', onVisibility)
  schedule()
  return () => {
    clearInterval(timer)
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
