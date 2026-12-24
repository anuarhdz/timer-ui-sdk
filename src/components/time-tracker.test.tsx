import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createAgent } from "@ui-sdk/react/agent"
import { renderToString } from "react-dom/server"
import { beforeEach, describe, expect, it } from "vite-plus/test"

import type { TimeEntry } from "../lib/entries"
import { STORAGE_KEY, localEntryStorage } from "../lib/entry-store"
import { addDays, atMinute, dayKey } from "../lib/time"
import { trackingMode } from "../lib/tracking-mode"
import { screenSize } from "../test/setup"
import { TimeTracker } from "./time-tracker"

const today = dayKey(Date.now())
const saved = () => localEntryStorage.load()
const seed = (...entries: Array<TimeEntry>) =>
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
const review: TimeEntry = {
  id: "review",
  description: "Design review",
  start: atMinute(today, 600),
  end: atMinute(today, 690),
}
const block = (name: RegExp) => screen.getByRole("button", { name })
const description = () =>
  screen.getByRole<HTMLInputElement>("textbox", {
    name: "What are you working on?",
  })

const days = () =>
  within(screen.getByRole("group", { name: "Time entries" })).getAllByRole(
    "group"
  )

const openMenu = async (target: HTMLElement) => {
  fireEvent.contextMenu(target, { button: 2 })
  return screen.findByRole("menu")
}

beforeEach(() => {
  trackingMode.set("timer")
})

describe("time tracker", () => {
  it("renders nothing that depends on the visitor on the server", () => {
    seed(review)
    const html = renderToString(<TimeTracker />)
    expect(html).toContain("Loading")
    expect(html).not.toContain("Design review")
  })

  it("starts with Enter, follows the description and stops", async () => {
    const user = userEvent.setup()
    render(<TimeTracker />)
    await user.type(description(), "Docs{Enter}")
    expect(saved()).toMatchObject([{ description: "Docs", end: null }])
    expect(block(/^Docs, running/)).toBeTruthy()

    await user.type(description(), " v2")
    expect(block(/^Docs v2, running/)).toBeTruthy()

    await user.click(screen.getByRole("button", { name: "Stop timer" }))
    expect(saved()).toHaveLength(1)
    expect(saved()[0].end).not.toBeNull()
    expect(description().value).toBe("")
    expect(screen.getByRole("timer").textContent).toBe("0:00:00")
    expect(screen.getByRole("button", { name: "Start timer" })).toBeTruthy()
  })

  it("starts and stops from the current time line", async () => {
    const user = userEvent.setup()
    render(<TimeTracker />)
    await user.type(description(), "Docs")
    await user.click(screen.getByRole("button", { name: "Track from now" }))
    expect(saved()).toMatchObject([{ description: "Docs", end: null }])
    expect(document.querySelector("[data-draft]")).toBeNull()
    const stop = screen.getByRole("button", { name: "Stop tracking" })
    expect(document.activeElement).toBe(stop)
    await user.click(stop)
    expect(saved()[0].end).not.toBeNull()
    expect(description().value).toBe("")
  })

  it("logs time already spent, ending now, only when asked", async () => {
    const user = userEvent.setup()
    render(<TimeTracker />)
    await user.click(screen.getByRole("switch", { name: "Timer" }))
    expect(screen.queryByRole("timer")).toBeNull()
    await user.type(
      screen.getByRole("textbox", { name: "What have you done?" }),
      "Docs"
    )
    const duration = screen.getByRole<HTMLInputElement>("textbox", {
      name: "Duration",
    })
    await user.type(duration, "1:30")
    expect(saved()).toEqual([])

    const before = Date.now()
    await user.click(screen.getByRole("button", { name: "Log time" }))
    const [entry] = saved()
    expect(saved()).toHaveLength(1)
    expect(entry.description).toBe("Docs")
    expect(entry.end! - entry.start).toBe(90 * 60_000)
    expect(entry.end).toBeGreaterThanOrEqual(before)
    expect(duration.value).toBe("")
    expect(await screen.findByText("Logged 1:30")).toBeTruthy()

    await user.type(duration, "45m{Enter}")
    expect(saved()).toHaveLength(2)
  })

  it("explains a duration it can't log and saves nothing", async () => {
    trackingMode.set("manual")
    const user = userEvent.setup()
    render(<TimeTracker />)
    await user.type(
      screen.getByRole("textbox", { name: "What have you done?" }),
      "Docs{Enter}"
    )
    const duration = screen.getByRole("textbox", { name: "Duration" })
    expect(document.activeElement).toBe(duration)
    expect(duration.getAttribute("aria-invalid")).toBe("true")
    expect(screen.getByText(/^Enter up to 24 hours/)).toBeTruthy()
    expect(saved()).toEqual([])
    // Closing keeps the times out of the way until the field is used again.
    await user.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(document.activeElement).toBe(duration)
    await user.type(duration, "1h")
    expect(screen.queryByText(/^Enter up to 24 hours/)).toBeNull()
  })

  it("logs a picked start, stop and day", async () => {
    trackingMode.set("manual")
    const user = userEvent.setup()
    render(<TimeTracker />)
    expect(screen.queryByRole("dialog")).toBeNull()
    const duration = screen.getByRole<HTMLInputElement>("textbox", {
      name: "Duration",
    })
    await user.click(duration)
    const times = await screen.findByRole("dialog", {
      name: "Start, stop and day",
    })
    expect(document.activeElement).toBe(duration)

    const fill = async (name: string, digits: string) => {
      const group = within(times).getByRole("group", { name })
      await user.click(within(group).getAllByRole("spinbutton")[0])
      await user.keyboard(digits)
    }
    const yesterday = addDays(today, -1)
    await user.click(within(times).getByRole("button", { name: /^Day: / }))
    if (yesterday.slice(0, 7) !== today.slice(0, 7)) {
      await user.click(within(times).getByRole("button", { name: /previous/i }))
    }
    const cell = within(times)
      .getAllByRole("gridcell")
      .find((other) => other.outerHTML.includes(yesterday))!
    await user.click(cell.querySelector("button") ?? cell)
    await fill("Start", "0800")
    await fill("Stop", "0915")
    expect(duration.value).toBe("1:15")
    expect(saved()).toEqual([])

    await user.keyboard("{Enter}")
    expect(saved()).toMatchObject([
      { start: atMinute(yesterday, 480), end: atMinute(yesterday, 555) },
    ])
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(document.activeElement).toBe(duration)
  })

  it("can start and stop from the line while logging manually", async () => {
    trackingMode.set("manual")
    const user = userEvent.setup()
    render(<TimeTracker />)
    await user.click(screen.getByRole("button", { name: "Track from now" }))
    const mode = screen.getByRole("switch", { name: "Timer" })
    expect(mode.getAttribute("aria-checked")).toBe("true")
    expect(mode.matches("[disabled], [aria-disabled=true]")).toBe(true)

    await user.click(screen.getByRole("button", { name: "Stop timer" }))
    expect(saved()).toHaveLength(1)
    expect(saved()[0].end).not.toBeNull()
    expect(screen.getByRole("button", { name: "Log time" })).toBeTruthy()
    expect(screen.queryByText(/^Enter up to 24 hours/)).toBeNull()
  })

  it("remembers the mode", async () => {
    const user = userEvent.setup()
    const { unmount } = render(<TimeTracker />)
    await user.click(screen.getByRole("switch", { name: "Timer" }))
    expect(localStorage.getItem("timer-ui-sdk:tracking-mode")).toBe("manual")
    unmount()
    render(<TimeTracker />)
    expect(screen.getByRole("button", { name: "Log time" })).toBeTruthy()
  })

  it("picks up a running timer after a reload", () => {
    seed({
      id: "run",
      description: "Docs",
      start: Date.now() - 3_600_000,
      end: null,
    })
    render(<TimeTracker />)
    expect(description().value).toBe("Docs")
    expect(screen.getByRole("timer").textContent).toMatch(/^1:00:0\d$/)
  })

  it("ignores saved data it can't read", () => {
    localStorage.setItem(STORAGE_KEY, "{broken")
    render(<TimeTracker />)
    expect(screen.getByRole("button", { name: "Start timer" })).toBeTruthy()
  })

  it("edits an entry in its popover and returns focus to it", async () => {
    const user = userEvent.setup()
    seed(review)
    render(<TimeTracker />)
    block(/^Design review/).focus()
    await user.keyboard("{Enter}")
    const dialog = await screen.findByRole("dialog", { name: "Edit entry" })
    const field = within(dialog).getByRole("textbox", {
      name: "Entry description",
    })
    await user.clear(field)
    await user.type(field, "Critique{Enter}")
    expect(saved()).toEqual([{ ...review, description: "Critique" }])
    await waitFor(() => expect(document.activeElement).toBe(block(/^Critique/)))
  })

  it("goes from one entry's editor to another's in one press", async () => {
    const user = userEvent.setup()
    seed(review, { ...review, id: "copy", description: "Planning" })
    render(<TimeTracker />)
    block(/^Design review/).focus()
    await user.keyboard("{Enter}")
    await screen.findByRole("dialog", { name: "Edit entry" })
    const target = document.querySelector<HTMLElement>('[data-span-id="copy"]')!
    // The page has no layout here, so say what's under the pointer.
    document.elementFromPoint = () => target
    await user.pointer({ keys: "[MouseLeft]", target })
    await waitFor(() => {
      const dialog = screen.getByRole("dialog", { name: "Edit entry" })
      expect(dialog.hasAttribute("data-open")).toBe(true)
      expect(
        within(dialog).getByRole<HTMLInputElement>("textbox", {
          name: "Entry description",
        }).value
      ).toBe("Planning")
    })
  })

  it("opens only the menu on a right click while editing another entry", async () => {
    const user = userEvent.setup()
    seed(review, { ...review, id: "copy", description: "Planning" })
    render(<TimeTracker />)
    block(/^Design review/).focus()
    await user.keyboard("{Enter}")
    await screen.findByRole("dialog", { name: "Edit entry" })
    const target = document.querySelector<HTMLElement>('[data-span-id="copy"]')!
    document.elementFromPoint = () => target
    await user.pointer({ keys: "[MouseRight]", target })
    await screen.findByRole("menu")
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 50)
        })
    )
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("adds an entry, opens its editor and leaves focus on its block", async () => {
    const user = userEvent.setup()
    render(<TimeTracker />)
    await user.click(screen.getByRole("button", { name: "Add entry" }))
    const dialog = await screen.findByRole("dialog", { name: "New entry" })
    expect(saved()).toEqual([])
    const field = within(dialog).getByRole("textbox", {
      name: "Entry description",
    })
    await user.type(field, "Planning{Enter}")
    expect(saved()).toMatchObject([{ description: "Planning" }])
    await waitFor(() => expect(document.activeElement).toBe(block(/^Planning/)))
  })

  it.each(["Cancel", "Escape"])("discards a new entry on %s", async (way) => {
    const user = userEvent.setup()
    render(<TimeTracker />)
    await user.click(screen.getByRole("button", { name: "Add entry" }))
    const dialog = await screen.findByRole("dialog", { name: "New entry" })
    expect(
      within(dialog).queryByRole("button", { name: "Delete entry" })
    ).toBeNull()
    expect(document.querySelector("[data-draft]")).not.toBeNull()
    if (way === "Escape") {
      await user.keyboard("{Escape}")
    } else {
      await user.click(within(dialog).getByRole("button", { name: way }))
    }
    await waitFor(() => expect(document.querySelector(".entry")).toBeNull())
    expect(saved()).toEqual([])
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "Calendar" })
    )
  })

  it("closes the editor when another tab deletes its entry", async () => {
    const user = userEvent.setup()
    seed(review)
    render(<TimeTracker />)
    await user.click(block(/^Design review/))
    await screen.findByRole("dialog", { name: "Edit entry" })
    act(() => {
      localStorage.clear()
      window.dispatchEvent(new StorageEvent("storage", { key: null }))
    })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("deletes with the keyboard and undoes it", async () => {
    const user = userEvent.setup()
    seed(review)
    render(<TimeTracker />)
    block(/^Design review/).focus()
    await user.keyboard("{Delete}")
    expect(saved()).toEqual([])
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "Calendar" })
    )
    await user.click(await screen.findByRole("button", { name: "Undo" }))
    expect(saved()).toEqual([review])
  })

  it("deletes from the context menu and undoes it", async () => {
    const user = userEvent.setup()
    seed(review)
    render(<TimeTracker />)
    const menu = await openMenu(block(/^Design review/))
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }))
    expect(saved()).toEqual([])
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("region", { name: "Calendar" })
      )
    )
    await user.click(await screen.findByRole("button", { name: "Undo" }))
    expect(saved()).toEqual([review])
  })

  it.each([
    ["within a day", review],
    [
      "across midnight",
      {
        ...review,
        start: atMinute(today, -60),
        end: atMinute(today, 60),
      },
    ],
  ])("duplicates an entry %s, once it's saved", async (_, entry) => {
    const user = userEvent.setup()
    seed(entry)
    render(<TimeTracker />)
    const [target] = screen.getAllByRole("button", { name: /^Design review/ })
    const menu = await openMenu(target)
    await user.click(within(menu).getByRole("menuitem", { name: "Duplicate" }))
    const dialog = await screen.findByRole("dialog", { name: "New entry" })
    expect(saved()).toEqual([entry])
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true)
    )
    await user.click(within(dialog).getByRole("button", { name: "Save" }))
    expect(saved()).toEqual([entry, { ...entry, id: expect.any(String) }])
    expect(saved()[1].id).not.toBe(entry.id)
  })

  it("can delete a running entry, but not duplicate it", async () => {
    const user = userEvent.setup()
    seed({ ...review, start: Date.now() - 60_000, end: null })
    render(<TimeTracker />)
    const [target] = screen.getAllByRole("button", { name: /^Design review/ })
    const menu = await openMenu(target)
    const duplicate = within(menu).getByRole("menuitem", { name: "Duplicate" })
    expect(duplicate.getAttribute("aria-disabled")).toBe("true")
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }))
    expect(saved()).toEqual([])
  })

  it("moves with the arrow keys and keeps focus", async () => {
    const user = userEvent.setup()
    seed(review)
    render(<TimeTracker />)
    block(/^Design review/).focus()
    await user.keyboard("{ArrowDown}")
    expect(saved()[0].start).toBe(atMinute(today, 615))
    expect(document.activeElement).toBe(block(/10:15 to 11:45$/))
  })

  it("starts on the day on a phone, and can still show the week", async () => {
    screenSize.narrow = true
    const user = userEvent.setup()
    render(<TimeTracker />)
    expect(days()).toHaveLength(1)
    await user.click(screen.getByRole("radio", { name: "Week" }))
    expect(days()).toHaveLength(7)
  })

  it("switches between day and week", async () => {
    const user = userEvent.setup()
    render(<TimeTracker />)
    expect(days()).toHaveLength(7)
    await user.click(screen.getByRole("radio", { name: "Day" }))
    expect(days()).toHaveLength(1)
    const before = screen.getByRole("heading", { level: 1 }).textContent
    await user.click(screen.getByRole("button", { name: "Next day" }))
    const heading = screen.getByRole("heading", { level: 1 })
    expect(heading.textContent).not.toBe(before)
    await user.click(screen.getByRole("button", { name: "Today" }))
    expect(heading.textContent).toBe(before)
  })
})

describe("agent", () => {
  let approve = false
  const agent = createAgent({ allow: (step) => !step.confirm || approve })
  const run = async (ref: string, action: string, ...args: Array<unknown>) => {
    let result: Awaited<ReturnType<typeof agent.act>> | undefined
    await act(async () => {
      result = await agent.act({ steps: [{ ref, action, args }] })
    })
    return result!
  }

  it("finds every control, runs the timer and needs a person to delete", async () => {
    seed(review)
    render(<TimeTracker />)
    const components = agent
      .snapshot()
      .filter(
        (entry) =>
          !entry.offPage &&
          entry.component !== "more" &&
          entry.component !== "closed"
      )
    for (const entry of components) {
      expect(entry.label, `${entry.component} has no name`).toBeTruthy()
    }
    expect(components.map((entry) => entry.label)).toEqual(
      expect.arrayContaining([
        "What are you working on?",
        "Start timer",
        "Previous week",
        "Next week",
        "Today",
        "Add entry",
        "View",
        "Time entries",
      ])
    )

    const typed = await run("What are you working on?", "setValue", "Plan")
    expect(typed.ok, typed.error?.message).toBe(true)
    const started = await run("Start timer", "press")
    expect(started.ok, started.error?.message).toBe(true)
    expect(saved().at(-1)).toMatchObject({ description: "Plan", end: null })

    const opened = await run("Time entries", "openEntry", "review")
    expect(opened.ok, opened.error?.message).toBe(true)
    await screen.findByRole("dialog", { name: "Edit entry" })
    expect((await run("Delete entry", "press")).ok).toBe(false)
    expect(saved()).toHaveLength(2)
    approve = true
    expect((await run("Delete entry", "press")).ok).toBe(true)
    expect(saved()).toHaveLength(1)
  })
})
