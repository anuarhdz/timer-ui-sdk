import { describe, expect, it } from "vite-plus/test"

import { parseDuration } from "./time"

const MINUTE = 60_000

describe("parseDuration", () => {
  it.each([
    ["1:30", 90],
    ["0:05", 5],
    ["90m", 90],
    ["45 min", 45],
    ["2h", 120],
    ["1.5h", 90],
    ["1,5 H", 90],
    ["1h 30m", 90],
    [" 1h30m ", 90],
    ["24:00", 1440],
  ])("reads %s", (text, minutes) => {
    expect(parseDuration(text)).toBe(minutes * MINUTE)
  })

  it.each([
    "",
    " ",
    "0",
    "0:00",
    "0m",
    "45",
    "1:75",
    "-1h",
    "abc",
    "24:01",
    "99h",
  ])("rejects %j", (text) => {
    expect(parseDuration(text)).toBeNull()
  })
})
