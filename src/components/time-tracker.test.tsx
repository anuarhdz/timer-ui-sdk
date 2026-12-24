import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createAgent } from "@ui-sdk/react/agent"
import { renderToString } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"

import type { TimeEntry } from "../lib/entries"
import { STORAGE_KEY, localEntryStorage } from "../lib/entry-store"
import { atMinute, dayKey } from "../lib/time"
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
