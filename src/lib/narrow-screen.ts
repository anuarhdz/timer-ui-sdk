/** Matches the breakpoint in `styles.css`. */
const QUERY = "(width < 40rem)"

/** Whether the screen is phone sized, for `useSyncExternalStore`. */
export const narrowScreen = {
  get: () => window.matchMedia(QUERY).matches,
  subscribe: (listener: () => void) => {
    const query = window.matchMedia(QUERY)
    query.addEventListener("change", listener)
    return () => query.removeEventListener("change", listener)
  },
}
