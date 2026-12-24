import { keepOneRunning } from "./entries"
import type { TimeEntry } from "./entries"

export const STORAGE_KEY = "timer-ui-sdk:entries"

/** Where entries are kept. Swap this to move them to a backend. */
export type EntryStorage = {
  load: () => Array<TimeEntry>
  /** Returns whether the entries were saved. */
  save: (entries: Array<TimeEntry>) => boolean
  /** Runs when something else, like another tab, changes the entries. */
  watch: (onChange: () => void) => () => void
}

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

function isEntry(value: unknown): value is TimeEntry {
  if (
    typeof value !== "object" ||
    value === null ||
    !("id" in value && "description" in value) ||
    !("start" in value && "end" in value)
  ) {
    return false
  }
  const { id, description, start, end } = value
  return (
    typeof id === "string" &&
    typeof description === "string" &&
    isTime(start) &&
    (end === null || (isTime(end) && end >= start))
  )
}

export const localEntryStorage: EntryStorage = {
  load() {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem(STORAGE_KEY) ?? "[]"
      )
      return Array.isArray(saved) ? keepOneRunning(saved.filter(isEntry)) : []
    } catch {
      return []
    }
  },
  save(entries) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
      return true
    } catch {
      return false
    }
  },
  watch(onChange) {
    const listener = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) {
        onChange()
      }
    }
    window.addEventListener("storage", listener)
    return () => window.removeEventListener("storage", listener)
  },
}

/** An external store for `useSyncExternalStore`. It reads storage on first use. */
export function createEntryStore(storage: EntryStorage = localEntryStorage) {
  let entries: Array<TimeEntry> | undefined
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())
  const get = () => (entries ??= storage.load())

  return {
    get,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      const unwatch = storage.watch(() => {
        entries = storage.load()
        notify()
      })
      return () => {
        listeners.delete(listener)
        unwatch()
      }
    },
    /** Returns whether the change was saved. It applies on screen either way. */
    update(change: (entries: Array<TimeEntry>) => Array<TimeEntry>) {
      entries = change(get())
      const saved = storage.save(entries)
      notify()
      return saved
    },
  }
}
