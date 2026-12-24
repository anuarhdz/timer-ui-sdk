import { describe, expect, it } from "vite-plus/test"

import {
  applySegment,
  dayTotal,
  describeSegment,
  elapsed,
  keepOneRunning,
  lanesFor,
  restoreEntry,
  runningEntry,
  segmentsOn,
  startTimer,
  stopTimer,
  visibleSpan,
} from "./entries"
import type { TimeEntry } from "./entries"
import { atMinute, dayBounds } from "./time"

const THURSDAY = "2026-12-24"
const FRIDAY = "2026-12-25"
const at = (time: string, day = THURSDAY) =>
  new Date(`${day}T${time}`).getTime()
const HOUR = 3_600_000

const entry = (
  id: string,
  start: number,
  end: number | null,
  description = id
): TimeEntry => ({ id, description, start, end })

describe("timer", () => {
  it("starts one entry at the exact time, and stops the one before it", () => {
    const first = startTimer([], {
      id: "a",
      description: " Docs ",
      now: at("09:07:31"),
    })
    expect(first).toEqual([entry("a", at("09:07:31"), null, "Docs")])

    const second = startTimer(first, {
      id: "b",
      description: "",
      now: at("10:00:02"),
    })
    expect(second[0].end).toBe(at("10:00:02"))
    expect(runningEntry(second)?.id).toBe("b")
    expect(runningEntry(stopTimer(second, at("10:30")))).toBeUndefined()
  })

  it("counts whole seconds and never goes below zero", () => {
    const running = entry("a", at("09:00:00.900"), null)
    expect(elapsed(running, at("09:00:02.010"))).toBe(2000)
    expect(elapsed(running, at("08:59:00"))).toBe(0)
  })

  it("keeps only the newest of several running timers", () => {
    const kept = keepOneRunning([
      entry("new", at("11:00"), null),
      entry("old", at("09:00"), null),
    ])
    expect(kept).toEqual([
      entry("new", at("11:00"), null),
      entry("old", at("09:00"), at("11:00")),
    ])
  })

  it("restores a deleted timer without leaving two running", () => {
    const restored = restoreEntry(
      [entry("new", at("11:00"), null)],
      entry("old", at("09:00"), null)
    )
    expect(restored.filter((other) => other.end === null)).toHaveLength(1)
    expect(runningEntry(restored)?.id).toBe("new")
  })
})

describe("days", () => {
  const late = entry("late", at("23:00"), at("01:30", FRIDAY))

  it("draws an entry that crosses midnight once per day, locked", () => {
    const segments = segmentsOn([late], [THURSDAY, FRIDAY], at("12:00"))
    expect(segments).toMatchObject([
      { track: THURSDAY, start: 1380, end: 1440, locked: true },
      { track: FRIDAY, start: 0, end: 90, locked: true },
    ])
    expect(new Set(segments.map((segment) => segment.id)).size).toBe(2)
    expect(segments.map(describeSegment)).toEqual([
      "late, Thursday 23:00 to 24:00",
      "late, Friday 00:00 to 01:30",
    ])
  })

  it("keeps an entry that ends exactly at midnight on its own day", () => {
    const ends = entry("ends", at("23:00"), at("00:00", FRIDAY))
    const segments = segmentsOn([ends], [THURSDAY, FRIDAY], at("12:00"))
    expect(segments).toHaveLength(1)
    expect(segments[0]).toMatchObject({ end: 1440, locked: false })
  })

  it("totals only the time within each day, running timer included", () => {
    const entries = [late, entry("run", at("09:00"), null)]
    const now = at("09:30")
    expect(dayTotal(entries, THURSDAY, now)).toBe(1.5 * HOUR)
    expect(dayTotal(entries, FRIDAY, now)).toBe(1.5 * HOUR)
  })

  it("counts real time on a day that clocks change", () => {
    const { start, end } = dayBounds("2026-11-01")
    expect(end - start).toBe(25 * HOUR)
    expect(dayTotal([entry("all", start, end)], "2026-11-01", end)).toBe(
      25 * HOUR
    )
    expect(atMinute("2026-11-01", 9 * 60)).toBe(at("09:00", "2026-11-01"))
  })
})

describe("blocks", () => {
  const exact = entry("a", at("09:07:31"), at("09:44:10"))
  const [segment] = segmentsOn([exact], [THURSDAY], 0)

  it("moves an entry without changing its exact duration", () => {
    const [moved] = applySegment(
      [exact],
      { ...segment, track: FRIDAY, start: 600, end: 645 },
      "move"
    )
    expect(moved.start).toBe(at("10:00", FRIDAY))
    expect(moved.end! - moved.start).toBe(exact.end! - exact.start)
  })

  it("resizes one end and leaves the other exact", () => {
    const [resized] = applySegment([exact], { ...segment, end: 600 }, "resize")
    expect(resized).toEqual({ ...exact, end: at("10:00") })
  })

  it("draws short entries taller, inside their day, without changing them", () => {
    const short = { ...segment, start: 1435, end: 1436 }
    expect(visibleSpan(short)).toMatchObject({ start: 1416, end: 1440 })
    expect(short.start).toBe(1435)
  })

  it("puts overlapping entries side by side, and touching ones in one lane", () => {
    const day = segmentsOn(
      [
        entry("a", at("09:00"), at("10:00")),
        entry("b", at("09:30"), at("11:00")),
        entry("c", at("12:00"), at("13:00")),
        entry("d", at("13:00"), at("14:00")),
      ],
      [THURSDAY],
      0
    )
    const lanes = lanesFor(day)
    expect(lanes.get("a")).toMatchObject({ lane: 0, lanes: 2 })
    expect(lanes.get("b")).toMatchObject({ lane: 1, lanes: 2 })
    expect(lanes.get("c")).toMatchObject({ lanes: 1 })
    expect(lanes.get("d")).toMatchObject({ lanes: 1 })
  })
})
