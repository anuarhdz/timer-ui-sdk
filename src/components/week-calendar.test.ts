import { checkServer, mount } from "@ui-sdk/core/testing"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import type { Segment } from "../lib/entries"
import { weekCalendar } from "./week-calendar"
import type { WeekCalendarOptions } from "./week-calendar"

const segment = (patch: Partial<Segment> = {}): Segment => ({
  id: "a",
  entryId: "a",
  title: "Design review",
  track: "2026-12-24",
  start: 600,
  end: 690,
  running: false,
  locked: false,
  ...patch,
})

const markup = `<root aria-label="Entries"><day value="2026-12-24" aria-label="Thursday"><entry value="a">A</entry></day><day value="2026-12-25" aria-label="Friday"></day></root>`

let view: ReturnType<typeof open>
function open(options: WeekCalendarOptions) {
  return mount(weekCalendar, options, markup)
}
afterEach(() => view?.unmount())

// An hour is 50 pixels, as on the page.
const layOut = (day: HTMLElement) => {
  day.getBoundingClientRect = () => new DOMRect(0, 0, 200, 1200)
}

describe("week calendar", () => {
  it("names each block with its day and time", () => {
    view = open({ segments: [segment()] })
    expect(view.part("entry", "a")?.getAttribute("aria-label")).toBe(
      "Design review, Thursday 10:00 to 11:30"
    )
  })

  it.each([
    ["ArrowDown", "move", { start: 615, end: 705 }],
    ["ArrowUp", "move", { start: 585, end: 675 }],
    ["ArrowRight", "move", { track: "2026-12-25", start: 600 }],
    ["Shift+ArrowDown", "resize", { start: 600, end: 705 }],
  ])("%s asks to %s the block", async (key, action, expected) => {
    const onSegmentsChange = vi.fn()
    view = open({ segments: [segment()], onSegmentsChange })
    await view.keys("Tab", key)
    const [value, details] = onSegmentsChange.mock.lastCall!
    expect(value[0]).toMatchObject(expected)
    expect(details).toMatchObject({ id: "a", action })
  })

  it.each([
    ["ArrowDown", { start: 510, end: 546 }, "08:30 to 09:06"],
    ["ArrowUp", { start: 480, end: 516 }, "08:00 to 08:36"],
    ["Shift+ArrowDown", { start: 487.5, end: 540 }, "08:07 to 09:00"],
  ])(
    "%s lands a block with exact times on the grid",
    async (key, expected, heard) => {
      const onSegmentsChange = vi.fn()
      const exact = segment({ start: 487.5, end: 523.5 })
      view = open({ segments: [exact], onSegmentsChange })
      await view.keys("Tab", key)
      expect(onSegmentsChange.mock.lastCall![0][0]).toMatchObject(expected)
      await view.settle()
      expect(view.announced.join()).toContain(heard)
    }
  )

  it.each([
    ["on the grid", segment(), { x: 3, y: 3 }],
    ["off the grid", segment({ start: 607, end: 697 }), { x: 0, y: 5 }],
    ["sideways", segment(), { x: 12, y: 0 }],
  ])("a click that wobbles %s still opens the block", async (_, block, by) => {
    const onSegmentsChange = vi.fn()
    const onSegmentPress = vi.fn()
    view = open({ segments: [block], onSegmentsChange, onSegmentPress })
    layOut(view.part("day", "2026-12-24")!)
    await view.drag(view.part("entry", "a")!, { by })
    expect(onSegmentPress).toHaveBeenCalledExactlyOnceWith(block)
    expect(onSegmentsChange).not.toHaveBeenCalled()
  })

  it("a real drag moves the block and doesn't open it", async () => {
    const onSegmentsChange = vi.fn()
    const onSegmentPress = vi.fn()
    view = open({ segments: [segment()], onSegmentsChange, onSegmentPress })
    layOut(view.part("day", "2026-12-24")!)
    await view.drag(view.part("entry", "a")!, { by: { x: 0, y: 25 } })
    expect(onSegmentsChange.mock.lastCall![0][0]).toMatchObject({ start: 630 })
    expect(onSegmentPress).not.toHaveBeenCalled()
  })

  it("Delete asks to delete the block", async () => {
    const onSegmentsChange = vi.fn()
    view = open({ segments: [segment()], onSegmentsChange })
    await view.keys("Tab", "Delete")
    expect(onSegmentsChange.mock.lastCall![1]).toMatchObject({
      id: "a",
      action: "delete",
    })
  })

  it("opens a locked block, but never moves or deletes it", async () => {
    const onSegmentsChange = vi.fn()
    const onSegmentPress = vi.fn()
    view = open({
      segments: [segment({ locked: true, running: true })],
      onSegmentsChange,
      onSegmentPress,
    })
    await view.keys("Tab", "ArrowDown", "Delete", "Enter")
    expect(onSegmentsChange).not.toHaveBeenCalled()
    expect(onSegmentPress).toHaveBeenCalledTimes(1)
    expect(view.part("entry", "a")?.hasAttribute("data-running")).toBe(true)
  })

  it("renders on the server", () => {
    view = open({ segments: [segment()] })
    checkServer(weekCalendar, { segments: [segment()] }, markup)
  })
})
