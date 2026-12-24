import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"

import type { TimeEntry } from "../lib/entries"
import { STORAGE_KEY, localEntryStorage } from "../lib/entry-store"
import { atMinute, dayKey } from "../lib/time"
import { trackingMode } from "../lib/tracking-mode"
import { AgentBridge, getAgent } from "./agent-bridge"
import { TimeTracker } from "./time-tracker"

type Step = { ref: string; action: string; args?: Array<unknown> }
type Result = Awaited<ReturnType<ReturnType<typeof getAgent>["act"]>>
type Tool = {
  name: string
  execute: (input: { steps: Array<Step> }) => Promise<Result>
}

const today = dayKey(Date.now())
const review: TimeEntry = {
  id: "review",
  description: "Design review",
  start: atMinute(today, 600),
  end: atMinute(today, 690),
}
const saved = () => localEntryStorage.load()
const press = (ref: string): Step => ({ ref, action: "press" })
const set = (ref: string, value: string): Step => ({
  ref,
  action: "setValue",
  args: [value],
})
const open: Step = {
  ref: "Time entries",
  action: "openEntry",
  args: ["review"],
}

const show = () =>
  render(
    <>
      <TimeTracker />
      <AgentBridge />
    </>
  )

const run = async (...steps: Array<Step>) => {
  let result: Result | undefined
  await act(async () => {
    result = await getAgent().act({ steps })
  })
  return result!
}

const remove = () => getAgent().act({ steps: [press("Delete entry")] })

/** Starts steps that stop to ask, and answers as the person. */
const runAnd = async (
  answer: "Allow" | "Deny",
  start: () => Promise<Result>
) => {
  const user = userEvent.setup()
  let pending: Promise<Result> | undefined
  act(() => {
    pending = start()
  })
  const dialog = await screen.findByRole("alertdialog")
  const asked = dialog.textContent
  // The agent can't see the question, so it can't answer it either.
  expect(JSON.stringify(getAgent().snapshot())).not.toContain("Allow")
  await user.click(within(dialog).getByRole("button", { name: answer }))
  let result: Result | undefined
  await act(async () => {
    result = await pending
  })
  return { asked, result: result! }
}

beforeEach(() => {
  trackingMode.set("timer")
})

describe("agent bridge", () => {
  it("names every control it shows", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([review]))
    show()
    const components = getAgent()
      .snapshot()
      .filter(
        ({ offPage, component }) =>
          !offPage && component !== "more" && component !== "closed"
      )
    for (const { component, label } of components) {
      expect(label, `${component} has no name`).toBeTruthy()
    }
    expect(components.map(({ label }) => label)).toEqual(
      expect.arrayContaining([
        "Start timer",
        "Timer",
        "Add entry",
        "Time entries",
      ])
    )
  })

  it("starts and stops a timer without asking", async () => {
    show()
    const started = await run(
      set("What are you working on?", "Plan"),
      press("Start timer")
    )
    expect(started.ok, started.error?.message).toBe(true)
    expect(saved()).toMatchObject([{ description: "Plan", end: null }])
    expect((await run(press("Stop timer"))).ok).toBe(true)
    expect(saved()[0].end).not.toBeNull()
  })

  it("logs past time without asking", async () => {
    show()
    const logged = await run(
      { ref: "Timer", action: "setChecked", args: [false] },
      set("What have you done?", "Docs"),
      set("Duration", "1:30"),
      press("Log time")
    )
    expect(logged.ok, logged.error?.message).toBe(true)
    const [entry] = saved()
    expect(entry.description).toBe("Docs")
    expect(entry.end! - entry.start).toBe(90 * 60_000)
  })

  it("asks before it deletes", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([review]))
    show()
    expect((await run(open)).ok).toBe(true)
    const denied = await runAnd("Deny", remove)
    expect(denied.asked).toContain("Deletes Design review")
    expect(denied.result.ok).toBe(false)
    expect(saved()).toEqual([review])

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    const allowed = await runAnd("Allow", remove)
    expect(allowed.result.ok, allowed.result.error?.message).toBe(true)
    expect(saved()).toEqual([])
  })

  it("asks before it changes a saved entry", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([review]))
    show()
    await run(open)
    const edited = await run(set("Entry description", "Critique"))
    expect(edited.ok, edited.error?.message).toBe(true)
    const { asked, result } = await runAnd("Allow", () =>
      getAgent().act({ steps: [press("Save")] })
    )
    expect(asked).toContain("Changes Design review")
    expect(result.ok, result.error?.message).toBe(true)
    expect(saved()).toEqual([{ ...review, description: "Critique" }])
  })

  it("can't use the menu that entries share", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([review]))
    show()
    const result = await run({ ref: "menu", action: "press", args: ["Delete"] })
    expect(result.ok).toBe(false)
    expect(screen.queryByRole("menu")).toBeNull()
    expect(saved()).toEqual([review])
  })
})

describe("browser tools", () => {
  afterEach(() => {
    Reflect.deleteProperty(document, "modelContext")
  })

  it("registers once, keeps asking, and leaves with the page", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([review]))
    const tools: Array<Tool> = []
    const signals: Array<AbortSignal> = []
    Object.assign(document, {
      modelContext: {
        registerTool: async (tool: Tool, options: { signal: AbortSignal }) => {
          tools.push(tool)
          signals.push(options.signal)
        },
      },
    })
    const { unmount } = show()
    expect(new Set(tools.map(({ name }) => name))).toEqual(
      new Set(["act", "query", "snapshot"])
    )
    expect(tools).toHaveLength(3)

    const { execute } = tools.find(({ name }) => name === "act")!
    const { result } = await runAnd("Deny", () =>
      execute({ steps: [open, press("Delete entry")] })
    )
    expect(result.ok).toBe(false)
    expect(saved()).toEqual([review])

    unmount()
    expect(signals.every(({ aborted }) => aborted)).toBe(true)
  })
})
