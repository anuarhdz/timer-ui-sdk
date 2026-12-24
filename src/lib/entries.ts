import { stackSpans } from "@ui-sdk/core"
import type { Span, SpanAction } from "@ui-sdk/core"

import {
  DAY_MINUTES,
  atMinute,
  dayBounds,
  dayKey,
  describeDay,
  formatMinute,
  minuteOfDay,
} from "./time"
import type { DayKey } from "./time"

export type TimeEntry = {
  id: string
  description: string
  start: number
  /** `null` while the timer runs. */
  end: number | null
}

/** The part of an entry that falls on one day, in minutes from midnight. */
export type Segment = Span & {
  entryId: string
  title: string
  running: boolean
  /** Running entries and ones that cross midnight can't be dragged. */
  locked: boolean
}

export const SNAP_MINUTES = 15
export const NEW_ENTRY_MINUTES = 30
/** The shortest a block is drawn, so its title stays readable. */
export const MIN_VISIBLE_MINUTES = 24

export function runningEntry(entries: ReadonlyArray<TimeEntry>) {
  return entries.find((entry) => entry.end === null)
}

const endOf = (entry: TimeEntry, now: number) =>
  entry.end ?? Math.max(now, entry.start)

export function elapsed(entry: TimeEntry, now: number): number {
  // Whole seconds on both sides, so the counter never skips one.
  const start = Math.floor(entry.start / 1000)
  return Math.max(0, Math.floor(now / 1000) - start) * 1000
}

export function stopTimer(entries: ReadonlyArray<TimeEntry>, now: number) {
  return entries.map((entry) =>
    entry.end === null ? { ...entry, end: endOf(entry, now) } : entry
  )
}

export function startTimer(
  entries: ReadonlyArray<TimeEntry>,
  { id, description, now }: { id: string; description: string; now: number }
): Array<TimeEntry> {
  return [
    ...stopTimer(entries, now),
    { id, description: description.trim(), start: now, end: null },
  ]
}

/** Adds time already spent. */
export function logTime(
  entries: ReadonlyArray<TimeEntry>,
  { description, ...entry }: TimeEntry
): Array<TimeEntry> {
  return [...entries, { ...entry, description: description.trim() }]
}

export function updateEntry(
  entries: ReadonlyArray<TimeEntry>,
  id: string,
  patch: Partial<Omit<TimeEntry, "id">>
): Array<TimeEntry> {
  return entries.map((entry) =>
    entry.id === id ? { ...entry, ...patch } : entry
  )
}

export function removeEntry(entries: ReadonlyArray<TimeEntry>, id: string) {
  return entries.filter((entry) => entry.id !== id)
}

/** Keeps only the newest timer running, and ends older ones where the next began. */
export function keepOneRunning(
  entries: ReadonlyArray<TimeEntry>
): Array<TimeEntry> {
  const running = entries
    .filter((entry) => entry.end === null)
    .sort((a, b) => a.start - b.start)
  const ends = new Map(
    running
      .slice(0, -1)
      .map((entry, index) => [entry.id, running[index + 1].start])
  )
  return entries.map((entry) => {
    const end = ends.get(entry.id)
    return end === undefined ? entry : { ...entry, end }
  })
}

export function restoreEntry(
  entries: ReadonlyArray<TimeEntry>,
  entry: TimeEntry
): Array<TimeEntry> {
  return keepOneRunning([...removeEntry(entries, entry.id), entry])
}

const crossesMidnight = (entry: TimeEntry, end: number) =>
  end > dayBounds(dayKey(entry.start)).end

export function segmentsOn(
  entries: ReadonlyArray<TimeEntry>,
  days: ReadonlyArray<DayKey>,
  now: number
): Array<Segment> {
  return days.flatMap((day) => {
    const bounds = dayBounds(day)
    return entries.flatMap((entry): Array<Segment> => {
      const end = endOf(entry, now)
      const startsHere = entry.start >= bounds.start && entry.start < bounds.end
      const reachesHere = entry.start < bounds.start && end > bounds.start
      if (!startsHere && !reachesHere) {
        return []
      }
      const split = crossesMidnight(entry, end)
      const start = minuteOfDay(entry.start, day)
      return [
        {
          id: split ? `${entry.id}:${day}` : entry.id,
          entryId: entry.id,
          title: entry.description,
          track: day,
          start,
          // The hour that repeats when clocks go back can end "before" it starts.
          end: Math.max(start, minuteOfDay(end, day)),
          running: entry.end === null,
          locked: split || entry.end === null,
        },
      ]
    })
  })
}

/** Time tracked within `day`, leaving out what falls on its neighbors. */
export function dayTotal(
  entries: ReadonlyArray<TimeEntry>,
  day: DayKey,
  now: number
): number {
  const bounds = dayBounds(day)
  return entries.reduce((total, entry) => {
    const from = Math.max(entry.start, bounds.start)
    const to = Math.min(endOf(entry, now), bounds.end)
    return total + Math.max(0, to - from)
  }, 0)
}

const snap = (minutes: number) =>
  Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES

/**
 * Lands an edited block on the grid. `createSpans` moves by whole steps, so a
 * block that starts at 08:07 would otherwise stay seven minutes off.
 */
export function snapSegment(
  segment: Segment,
  before: Segment,
  action: SpanAction
): Segment {
  if (action === "move") {
    const start = snap(segment.start)
    return { ...segment, start, end: start + before.end - before.start }
  }
  if (action === "resize") {
    return {
      ...segment,
      start:
        segment.start === before.start ? before.start : snap(segment.start),
      end: segment.end === before.end ? before.end : snap(segment.end),
    }
  }
  return segment
}

/**
 * Applies what someone did to a block. Only the edge they moved snaps: moving
 * keeps the exact duration, and resizing leaves the other end alone.
 */
export function applySegment(
  entries: ReadonlyArray<TimeEntry>,
  segment: Segment,
  action: SpanAction
): Array<TimeEntry> {
  const { track: day } = segment
  if (action === "delete") {
    return removeEntry(entries, segment.entryId)
  }
  if (action === "draw") {
    return [
      ...entries,
      {
        id: segment.entryId,
        description: segment.title,
        start: atMinute(day, segment.start),
        end: atMinute(day, segment.end),
      },
    ]
  }
  return entries.map((entry) => {
    if (entry.id !== segment.entryId || entry.end === null) {
      return entry
    }
    if (action === "move") {
      const duration = entry.end - entry.start
      const start = Math.min(
        atMinute(day, segment.start),
        dayBounds(day).end - duration
      )
      return { ...entry, start, end: start + duration }
    }
    const moved = (time: number, minute: number) =>
      Math.abs(minuteOfDay(time, day) - minute) > 0.001
    return {
      ...entry,
      start: moved(entry.start, segment.start)
        ? atMinute(day, segment.start)
        : entry.start,
      end: moved(entry.end, segment.end)
        ? atMinute(day, segment.end)
        : entry.end,
    }
  })
}

/** Where a block is drawn: at least `MIN_VISIBLE_MINUTES` tall and inside its day. */
export function visibleSpan<S extends Span>(span: S): S {
  const start = Math.min(span.start, DAY_MINUTES - MIN_VISIBLE_MINUTES)
  return {
    ...span,
    start,
    end: Math.max(span.end, start + MIN_VISIBLE_MINUTES),
  }
}

/** Side by side lanes for one day's blocks, based on the space they're drawn in. */
export function lanesFor(segments: ReadonlyArray<Segment>) {
  return stackSpans(segments.map(visibleSpan))
}

export const titleOf = (description: string) => description || "No description"

export function describeSegment(segment: Segment): string {
  const { weekday } = describeDay(segment.track)
  const start = formatMinute(segment.start)
  return segment.running
    ? `${titleOf(segment.title)}, running, ${weekday} since ${start}`
    : `${titleOf(segment.title)}, ${weekday} ${start} to ${formatMinute(segment.end)}`
}
