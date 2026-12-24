import { describe, expect, it } from "vite-plus/test"

import {
  EMPTY_DRAFT,
  spanOf,
  timesOf,
  withDuration,
  withTimes,
} from "./manual-draft"

const at = (time: string) => new Date(time).getTime()
const NOW = at("2026-12-24T10:17:30")
const typed = (duration: string) => withDuration(EMPTY_DRAFT, duration)

describe("manual draft", () => {
  it("ends now until a time is picked", () => {
    const draft = typed("1:30")
    expect(timesOf(draft, NOW)).toMatchObject({ start: "08:47", stop: "10:17" })
    expect(spanOf(draft, NOW + 1000)).toEqual({
      start: NOW + 1000 - 90 * 60_000,
      end: NOW + 1000,
    })
  })

  it("works out the duration from the times, in either order", () => {
    const start = { start: "08:00" }
    const stop = { stop: "09:15" }
    for (const [first, second] of [
      [start, stop],
      [stop, start],
    ]) {
      const draft = withTimes(withTimes(EMPTY_DRAFT, first, NOW), second, NOW)
      expect(draft.duration).toBe("1:15")
      expect(spanOf(draft, NOW)).toEqual({
        start: at("2026-12-24T08:00"),
        end: at("2026-12-24T09:15"),
      })
    }
  })

  it("keeps the picked stop when the duration changes", () => {
    const picked = withTimes(typed("1h"), { stop: "09:00" }, NOW)
    const draft = withDuration(withDuration(picked, "2"), "2h")
    expect(timesOf(draft, NOW)).toMatchObject({ start: "07:00", stop: "09:00" })
  })

  it("counts back past midnight, and forward again", () => {
    const picked = withTimes(typed("1h"), { stop: "10:00" }, NOW)
    const long = withDuration(picked, "12h")
    expect(timesOf(long, NOW)).toMatchObject({
      day: "2026-12-23",
      start: "22:00",
    })
    expect(timesOf(withDuration(long, "1h"), NOW)).toMatchObject({
      day: "2026-12-24",
      start: "09:00",
    })
  })

  it("runs past midnight on an earlier day, but never into tomorrow", () => {
    const today = withTimes(EMPTY_DRAFT, { start: "23:00", stop: "01:00" }, NOW)
    expect(today.duration).toBe("")
    expect(spanOf(today, NOW)).toBeNull()
    const yesterday = withTimes(today, { day: "2026-12-23" }, NOW)
    expect(spanOf(yesterday, NOW)).toEqual({
      start: at("2026-12-23T23:00"),
      end: at("2026-12-24T01:00"),
    })
  })

  it("moves the same times to another day", () => {
    const draft = withTimes(typed("1:30"), { day: "2026-12-21" }, NOW)
    expect(spanOf(draft, NOW)).toEqual({
      start: at("2026-12-21T08:47"),
      end: at("2026-12-21T10:17"),
    })
  })

  it("has nothing to log while a time is incomplete", () => {
    expect(spanOf(withTimes(typed("1h"), { start: null }, NOW), NOW)).toBeNull()
  })
})
