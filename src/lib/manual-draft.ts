import { atMinute, dayKey, formatTotal, parseDuration, toTime } from "./time"
import type { DayKey } from "./time"

/** Times somebody picked. `day` is the day of the start. */
type Times = {
  day: DayKey
  start: string | null
  stop: string | null
  /** The moment `stop` stands for, which a new duration counts back from. */
  end: number
}

/**
 * Time being logged by hand. The duration is what gets logged, and picking
 * times rewrites it. Without `times`, it ends whenever it's logged.
 */
export type ManualDraft = { duration: string; times: Times | null }

export const EMPTY_DRAFT: ManualDraft = { duration: "", times: null }

const at = (day: DayKey, time: string) => {
  const [hours, minutes] = time.split(":").map(Number)
  return atMinute(day, hours * 60 + minutes)
}

const timesFrom = (start: number, end: number): Times => ({
  day: dayKey(start),
  start: toTime(start),
  stop: toTime(end),
  end,
})

export function timesOf({ duration, times }: ManualDraft, now: number): Times {
  return times ?? timesFrom(now - (parseDuration(duration) ?? 0), now)
}

/** Keeps the stop and moves the start. */
export function withDuration(draft: ManualDraft, duration: string) {
  const length = parseDuration(duration)
  const { times } = draft
  return {
    duration,
    times: times && length ? timesFrom(times.end - length, times.end) : times,
  }
}

/** Works the duration out again, or empties it if the times don't make one. */
export function withTimes(
  draft: ManualDraft,
  patch: Partial<Pick<Times, "day" | "start" | "stop">>,
  now: number
): ManualDraft {
  const next = { ...timesOf(draft, now), ...patch }
  const { day, start, stop } = next
  if (start === null || stop === null) {
    return { duration: "", times: next }
  }
  const from = at(day, start)
  let end = at(day, stop)
  if (end < from) {
    // Past midnight, unless that would be tomorrow.
    const overnight = atMinute(day, 24 * 60) + (end - atMinute(day, 0))
    if (dayKey(overnight) > dayKey(now)) {
      return { duration: "", times: { ...next, end } }
    }
    end = overnight
  }
  return {
    duration: end === from ? "" : formatTotal(end - from),
    times: { ...next, end },
  }
}

export function spanOf({ duration, times }: ManualDraft, now: number) {
  const length = parseDuration(duration)
  if (length === null || times?.start === null) {
    return null
  }
  const start = times ? at(times.day, times.start) : now - length
  return { start, end: start + length }
}
