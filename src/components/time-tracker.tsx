"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"

import { Button } from "@ui-sdk/react/button"
import { usePreference } from "@ui-sdk/react/preferences"
import {
  Menu,
  MenuContent,
  MenuItem,
  createMenuController,
} from "@ui-sdk/react/menu"
import {
  Popover,
  PopoverContent,
  createPopoverController,
} from "@ui-sdk/react/popover"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control"
import {
  Toast,
  ToastAction,
  ToastRegion,
  ToastTitle,
  createToaster,
} from "@ui-sdk/react/toast"

import { clock } from "../lib/clock"
import {
  NEW_ENTRY_MINUTES,
  SNAP_MINUTES,
  applySegment,
  logTime,
  removeEntry,
  restoreEntry,
  runningEntry,
  startTimer,
  stopTimer,
  titleOf,
  updateEntry,
} from "../lib/entries"
import type { Segment, TimeEntry } from "../lib/entries"
import { createId } from "../lib/id"
import { narrowScreen } from "../lib/narrow-screen"
import { createEntryStore } from "../lib/entry-store"
import {
  DAY_MINUTES,
  addDays,
  atMinute,
  dayKey,
  describeDay,
  formatRange,
  formatTotal,
  minuteOfDay,
  weekOf,
} from "../lib/time"
import type { DayKey } from "../lib/time"
import { trackingMode } from "../lib/tracking-mode"
import { CalendarView } from "./calendar-view"
import type { EntryTarget } from "./calendar-view"
import { EntryEditor } from "./entry-editor"
import { Icon } from "./icons"
import { TimerBar } from "./timer-bar"
import type { SegmentsChangeDetails } from "./week-calendar"

type View = "day" | "week"

/** The server knows neither the visitor's time zone nor their saved entries. */
const onServer = () => null

export function TimeTracker() {
  const [store] = useState(() => createEntryStore())
  const entries = useSyncExternalStore(store.subscribe, store.get, onServer)
  const now = useSyncExternalStore(clock.subscribe, clock.get, onServer)

  if (entries === null || now === null) {
    return (
      <main className="tracker" aria-busy="true">
        <p className="tracker-loading">Loading your time entries…</p>
      </main>
    )
  }
  return (
    <Tracker
      entries={entries}
      now={now}
      update={(change) => store.update(change)}
    />
  )
}

type TrackerProps = {
  entries: Array<TimeEntry>
  now: number
  update: (change: (entries: Array<TimeEntry>) => Array<TimeEntry>) => boolean
}

function Tracker({ entries, now, update }: TrackerProps) {
  const narrow = useSyncExternalStore(
    narrowScreen.subscribe,
    narrowScreen.get,
    () => false
  )
  // `null` follows the screen: a day on a phone, a week on anything wider.
  const [pickedView, setPickedView] = useState<View | null>(null)
  const view = pickedView ?? (narrow ? "day" : "week")
  // `null` follows today, also past midnight.
  const [pickedDay, setPickedDay] = useState<DayKey | null>(null)
  const [scrollKey, setScrollKey] = useState(0)
  // A new entry stays here, out of storage and totals, until it's saved.
  const [draft, setDraft] = useState<TimeEntry | null>(null)
  const { value: mode } = usePreference(trackingMode)
  // What the next timer or logged entry will be called.
  const [description, setDescription] = useState("")
  const [popover] = useState(() => createPopoverController<string>())
  const [menu] = useState(() => createMenuController<EntryTarget>())
  const [toast] = useState(() => createToaster({ duration: 8000 }))
  const scroller = useRef<HTMLElement>(null)
  const editedBlock = useRef<string | null>(null)
  // Where a press outside closed the editor, which may be on another block.
  const pressedOutside = useRef<{ x: number; y: number } | null>(null)

  const running = runningEntry(entries)
  const today = dayKey(now)
  const day = pickedDay ?? today
  const days = view === "week" ? weekOf(day) : [day]
  const step = view === "week" ? 7 : 1

  const change = (next: (entries: Array<TimeEntry>) => Array<TimeEntry>) => {
    const saved = update(next)
    if (!saved) {
      toast.error("Couldn't save. Your changes will be lost on reload.")
    }
    return saved
  }

  // An entry that crosses midnight has a block per day, like `id:2026-12-24`.
  const blockOf = (id: string) =>
    scroller.current?.querySelector<HTMLElement>(
      `[data-span-id="${CSS.escape(id)}"], [data-span-id^="${CSS.escape(id)}:"]`
    )

  const edit = (entryId: string, blockId: string) => {
    const anchor = blockOf(blockId)
    if (anchor) {
      editedBlock.current = blockId
      void popover.open({ payload: entryId, anchor })
    }
  }

  /** Goes from one entry's editor to another's in a single press. */
  const openPressedBlock = () => {
    const point = pressedOutside.current
    pressedOutside.current = null
    const block =
      point &&
      document
        .elementFromPoint(point.x, point.y)
        ?.closest<HTMLElement>("[data-span-id]")
    const blockId = block?.dataset.spanId
    const entry = entries.find(
      ({ id }) => blockId === id || blockId?.startsWith(`${id}:`)
    )
    if (blockId && entry && entry.id !== popover.getPayload()) {
      edit(entry.id, blockId)
    }
  }

  const remove = (entry: TimeEntry) => {
    change((current) => removeEntry(current, entry.id))
    // The focused block is gone, so keep the keyboard in the calendar.
    scroller.current?.focus({ preventScroll: true })
    toast(`Deleted ${titleOf(entry.description)}`, {
      action: {
        label: "Undo",
        onAction: () => change((current) => restoreEntry(current, entry)),
      },
    })
  }

  // A new block needs to be on the page before its editor can open beside it.
  useEffect(() => {
    if (draft) {
      blockOf(draft.id)?.scrollIntoView({ block: "nearest" })
      edit(draft.id, draft.id)
      // Its block goes away unless it's saved, so it can't take focus back.
      editedBlock.current = null
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  // Another tab can delete the entry that's being edited here.
  useEffect(() => {
    const edited = popover.getPayload()
    if (
      edited &&
      edited !== draft?.id &&
      !entries.some((entry) => entry.id === edited)
    ) {
      popover.close()
    }
  }, [draft, entries, popover])

  const onSegmentsChange = (
    segments: Array<Segment>,
    { id, action }: SegmentsChangeDetails
  ) => {
    if (action === "delete") {
      const entry = entries.find((other) => other.id === id)
      if (entry) {
        remove(entry)
      }
      return
    }
    const segment = segments.find((other) => other.id === id)
    if (segment && action === "draw") {
      setDraft(applySegment([], segment, action)[0])
    } else if (segment) {
      change((current) => applySegment(current, segment, action))
    }
  }

  const start = () => {
    change((current) =>
      startTimer(current, { id: createId(), description, now: Date.now() })
    )
    setDescription("")
  }
  const stop = () => change((current) => stopTimer(current, Date.now()))

  const log = (span: { start: number; end: number }) => {
    const saved = change((current) =>
      logTime(current, { id: createId(), description, ...span })
    )
    setDescription("")
    // The entry can land outside the days on screen.
    if (saved) {
      const loggedDay = dayKey(span.start)
      const where =
        loggedDay === today ? "" : ` on ${describeDay(loggedDay).full}`
      toast(`Logged ${formatTotal(span.end - span.start)}${where}`)
    }
  }

  const addEntry = () => {
    const target = days.includes(today) ? today : days[0]
    const minute =
      target === today
        ? Math.floor(minuteOfDay(now, today) / SNAP_MINUTES) * SNAP_MINUTES
        : 9 * 60
    const start = Math.min(minute, DAY_MINUTES - NEW_ENTRY_MINUTES)
    setDraft({
      id: createId(),
      description: "",
      start: atMinute(target, start),
      end: atMinute(target, start + NEW_ENTRY_MINUTES),
    })
  }

  return (
    <main className="tracker">
      <TimerBar
        running={running}
        description={running ? running.description : description}
        now={now}
        mode={mode}
        onModeChange={(next) => trackingMode.set(next)}
        onStart={start}
        onStop={stop}
        onLog={log}
        onDescriptionChange={(next) => {
          if (running) {
            change((current) =>
              updateEntry(current, running.id, { description: next })
            )
          } else {
            setDescription(next)
          }
        }}
      />

      <div className="tracker-toolbar">
        <Button
          aria-label={`Previous ${view}`}
          onClick={() => setPickedDay(addDays(day, -step))}
        >
          <Icon name="previous" />
        </Button>
        <Button
          aria-label={`Next ${view}`}
          onClick={() => setPickedDay(addDays(day, step))}
        >
          <Icon name="next" />
        </Button>
        <Button
          onClick={() => {
            setPickedDay(null)
            setScrollKey((key) => key + 1)
          }}
        >
          Today
        </Button>
        <h1 aria-live="polite">{formatRange(days)}</h1>
        <Button onClick={addEntry}>
          <Icon name="plus" />
          Add entry
        </Button>
        <SegmentedControl
          aria-label="View"
          value={view}
          onValueChange={(next) => {
            if (next) {
              setPickedView(next)
            }
          }}
        >
          <SegmentedControlIndicator />
          <SegmentedControlItem value="day">Day</SegmentedControlItem>
          <SegmentedControlItem value="week">Week</SegmentedControlItem>
        </SegmentedControl>
      </div>

      <CalendarView
        entries={entries}
        draft={draft}
        days={days}
        now={now}
        scrollKey={scrollKey}
        scrollerRef={scroller}
        menu={menu}
        onToggleTimer={running ? stop : start}
        onSegmentsChange={onSegmentsChange}
        onSegmentPress={(segment) => edit(segment.entryId, segment.id)}
      />

      <Menu
        controller={menu}
        onAction={(action) => {
          const target = menu.getPayload()
          const entry = entries.find((other) => other.id === target?.entryId)
          if (entry && action === "delete") {
            remove(entry)
          } else if (entry && action === "duplicate") {
            // Like any new entry, it's only kept once it's saved.
            setDraft({ ...entry, id: createId() })
          }
        }}
      >
        <MenuContent<EntryTarget>
          finalFocus={() => {
            const target = menu.getPayload()
            return (target && blockOf(target.blockId)) ?? scroller.current
          }}
        >
          {({ payload }) => (
            <>
              {/* Only one timer runs at a time, so a copy couldn't run too. */}
              <MenuItem
                value="duplicate"
                disabled={payload?.entryId === running?.id}
              >
                Duplicate
              </MenuItem>
              <MenuItem
                value="delete"
                destructive
                data-agent-confirm="Deletes this entry"
              >
                Delete
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>

      <Popover
        controller={popover}
        // So a tap outside only closes the editor, and doesn't draw another entry.
        modal
        onOpenChange={(open, { reason, event }) => {
          pressedOutside.current =
            !open &&
            reason === "outside-press" &&
            event &&
            "clientX" in event &&
            // The other button opens the block's menu instead.
            event.button === 0 &&
            !event.ctrlKey
              ? { x: event.clientX, y: event.clientY }
              : null
        }}
        onOpenChangeComplete={(open) => {
          if (!open) {
            setDraft(null)
            // Opened while the last one is still closing, it stays marked closed.
            setTimeout(openPressedBlock)
          }
        }}
      >
        <PopoverContent<string>
          // A day's blocks fill the width, so there's no room beside them.
          side={narrow || view === "day" ? "bottom" : "right"}
          align="start"
          sideOffset={8}
          finalFocus={() =>
            (editedBlock.current ? blockOf(editedBlock.current) : null) ??
            scroller.current
          }
        >
          {({ payload }) => {
            const isNew = payload !== undefined && draft?.id === payload
            const entry = isNew
              ? draft
              : entries.find((other) => other.id === payload)
            return (
              entry && (
                <EntryEditor
                  key={`${entry.id}:${entry.end === null}`}
                  entry={entry}
                  onSave={(patch) => {
                    if (isNew) {
                      change((current) => [...current, { ...entry, ...patch }])
                      setDraft(null)
                      editedBlock.current = entry.id
                    } else {
                      change((current) => updateEntry(current, entry.id, patch))
                    }
                    popover.close()
                  }}
                  onDelete={
                    isNew
                      ? undefined
                      : () => {
                          popover.close()
                          remove(entry)
                        }
                  }
                />
              )
            )
          }}
        </PopoverContent>
      </Popover>

      <ToastRegion toaster={toast}>
        {() => (
          <Toast>
            <ToastTitle />
            <ToastAction />
          </Toast>
        )}
      </ToastRegion>
    </main>
  )
}
