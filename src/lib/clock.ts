let now = 0
let timeout: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function tick() {
  now = Date.now()
  listeners.forEach((listener) => listener())
  // Aim just past the next second, so ticks don't drift.
  timeout = setTimeout(tick, 1000 - (now % 1000) + 5)
}

/** The current time, updated once a second, for `useSyncExternalStore`. */
export const clock = {
  get: () => (now ||= Date.now()),
  subscribe: (listener: () => void) => {
    listeners.add(listener)
    if (listeners.size === 1) {
      tick()
    }
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0) {
        clearTimeout(timeout)
        now = 0
      }
    }
  },
}
