"use client"

import { useLayoutEffect, useRef } from "react"
import type { Ref } from "react"

import { Button } from "@ui-sdk/react/button"
import { MenuContextTrigger } from "@ui-sdk/react/menu"
import type { createMenuController } from "@ui-sdk/react/menu"

import {
  dayTotal,
  elapsed,
  runningEntry,
  segmentsOn,
  titleOf,
} from "../lib/entries"
import type { Segment, TimeEntry } from "../lib/entries"
import {
  DAY_MINUTES,
  dayKey,
  describeDay,
  formatElapsed,
  formatMinute,
  formatTotal,
  minuteOfDay,
} from "../lib/time"
import type { DayKey } from "../lib/time"
import { Icon } from "./icons"
import type { SegmentsChangeDetails } from "./week-calendar"
import { CalendarDay, CalendarEntry, CalendarRoot } from "./week-calendar-parts"

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const percent = (minutes: number) => `${(minutes / DAY_MINUTES) * 100}%`

/** The entry a context menu is for, and the block it was opened on. */
export type EntryTarget = { entryId: string; blockId: string }

type CalendarViewProps = {
  entries: ReadonlyArray<TimeEntry>
  /** A new entry that isn't saved yet. It shows, but doesn't count. */
  draft: TimeEntry | null
  days: ReadonlyArray<DayKey>
  now: number
  /** Scrolls to the current time again each time it changes. */
  scrollKey: number
  scrollerRef: Ref<HTMLElement>
  menu: ReturnType<typeof createMenuController<EntryTarget>>
  onToggleTimer: () => void
  onSegmentsChange: (
    value: Array<Segment>,
    details: SegmentsChangeDetails
  ) => void
  onSegmentPress: (segment: Segment) => void
}

export function CalendarView({
  entries,
  draft,
  days,
  now,
  scrollKey,
  scrollerRef,
  menu,
  onToggleTimer,
  onSegmentsChange,
  onSegmentPress,
}: CalendarViewProps) {
  const today = dayKey(now)
  const hours = useRef<HTMLDivElement>(null)
  const running = runningEntry(entries)

  useLayoutEffect(() => {
    const grid = hours.current
    const scroller = grid?.closest<HTMLElement>(".calendar")
    if (grid && scroller) {
      const minute = minuteOfDay(Date.now(), dayKey(Date.now()))
      const hour = grid.offsetHeight / 24
      const top = (minute / 60) * hour - scroller.clientHeight / 3
      // Start just above an hour line, so its label isn't cut in half.
      scroller.scrollTop = Math.floor(top / hour) * hour - 12
      // On a narrow screen, today can start out of view.
      const heading = scroller.querySelector<HTMLElement>("[aria-current]")
      scroller.scrollLeft = heading
        ? heading.offsetLeft - grid.offsetWidth - 16
        : 0
    }
  }, [scrollKey])

  return (
    <section
      ref={scrollerRef}
      className="calendar"
      aria-label="Calendar"
      // The region scrolls, so the keyboard needs a way to reach it.
      tabIndex={0}
    >
      <div className="calendar-header">
        <div className="calendar-corner" />
        {days.map((day) => {
          const { short, date, full } = describeDay(day)
          const total = dayTotal(entries, day, now)
          return (
            <div
              key={day}
              className="calendar-heading"
              aria-current={day === today ? "date" : undefined}
            >
              <span className="visually-hidden">{full}</span>
              <span aria-hidden="true" className="calendar-weekday">
                {short}
              </span>
              <span aria-hidden="true" className="calendar-date">
                {date}
              </span>
              <span className="calendar-total" data-empty={total < 60_000}>
                <span className="visually-hidden">Tracked </span>
                {formatTotal(total)}
              </span>
            </div>
          )
        })}
      </div>
      <CalendarRoot
        className="calendar-grid"
        aria-label="Time entries"
        segments={segmentsOn(draft ? [...entries, draft] : entries, days, now)}
        onSegmentsChange={onSegmentsChange}
        onSegmentPress={onSegmentPress}
      >
        {({ segments }) => (
          <>
            <div ref={hours} className="calendar-hours" aria-hidden="true">
              {HOURS.slice(1).map((hour) => (
                <span key={hour} style={{ top: percent(hour * 60) }}>
                  {formatMinute(hour * 60)}
                </span>
              ))}
            </div>
            {days.map((day) => (
              <CalendarDay
                key={day}
                value={day}
                className="calendar-day"
                aria-label={describeDay(day).full}
              >
                {segments
                  .filter((segment) => segment.track === day)
                  .map((segment) => (
                    <CalendarEntry
                      key={segment.id}
                      value={segment.id}
                      className="entry"
                      render={
                        <MenuContextTrigger
                          controller={menu}
                          disabled={segment.entryId === draft?.id}
                          payload={{
                            entryId: segment.entryId,
                            blockId: segment.id,
                          }}
                        />
                      }
                      data-draft={
                        segment.entryId === draft?.id ? "" : undefined
                      }
                      data-compact={
                        segment.end - segment.start < 40 ? "" : undefined
                      }
                    >
                      {!segment.locked && <span data-span-edge="start" />}
                      <span className="entry-title">
                        {titleOf(segment.title)}
                      </span>
                      <span className="entry-time">
                        {segment.running && running
                          ? formatElapsed(elapsed(running, now))
                          : `${formatMinute(segment.start)} – ${formatMinute(segment.end)}`}
                      </span>
                      {!segment.locked && <span data-span-edge="end" />}
                    </CalendarEntry>
                  ))}
                {day === today && (
                  <div
                    className="calendar-now"
                    style={{ top: percent(minuteOfDay(now, day)) }}
                  >
                    <Button
                      aria-label={running ? "Stop tracking" : "Track from now"}
                      // A press here isn't a press on the empty slot behind it.
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={onToggleTimer}
                    >
                      <Icon name={running ? "stop" : "play"} />
                    </Button>
                  </div>
                )}
              </CalendarDay>
            ))}
          </>
        )}
      </CalendarRoot>
    </section>
  )
}
