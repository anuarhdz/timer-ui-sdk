"use client"

import { useRef, useState } from "react"
import type { RefObject } from "react"

import {
  Calendar,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
} from "@ui-sdk/react/calendar"
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/react/collapsible"
import { Field, FieldLabel } from "@ui-sdk/react/field"
import { Input } from "@ui-sdk/react/input"
import { Popover, PopoverContent, PopoverTitle } from "@ui-sdk/react/popover"
import { TimeInput } from "@ui-sdk/react/time-input"

import { timesOf, withDuration, withTimes } from "../lib/manual-draft"
import type { ManualDraft } from "../lib/manual-draft"
import { dayKey, describeDay } from "../lib/time"
import { Icon } from "./icons"

type DurationFieldProps = {
  draft: ManualDraft
  now: number
  error: string
  open: boolean
  inputRef: RefObject<HTMLInputElement | null>
  onOpenChange: (open: boolean) => void
  onChange: (draft: ManualDraft) => void
}

/** A duration, with its start, stop and day in a popover while it's in use. */
export function DurationField({
  draft,
  now,
  error,
  open,
  inputRef,
  onOpenChange,
  onChange,
}: DurationFieldProps) {
  const root = useRef<HTMLDivElement>(null)
  const [picksDay, setPicksDay] = useState(false)
  const { day, start, stop } = timesOf(draft, now)

  const isInput = (target: EventTarget | null | undefined) =>
    target !== null && target === inputRef.current
  const isInside = (target: Element | null) =>
    root.current?.contains(target) === true

  return (
    <div
      ref={root}
      className="timer-duration"
      onBlur={(event) => {
        if (event.relatedTarget && !isInside(event.relatedTarget)) {
          onOpenChange(false)
        }
      }}
    >
      <Field invalid={error ? true : undefined}>
        <FieldLabel className="visually-hidden">Duration</FieldLabel>
        <Input
          ref={inputRef}
          autoComplete="off"
          placeholder="0:00"
          value={draft.duration}
          onValueChange={(next) => onChange(withDuration(draft, next))}
          onClick={() => onOpenChange(true)}
          onFocus={(event) => {
            // Closing the popover hands focus back, which shouldn't reopen it.
            if (!isInside(event.relatedTarget)) {
              onOpenChange(true)
            }
          }}
        />
      </Field>
      <Popover
        open={open}
        onOpenChange={(next, details) => {
          const event = details.event
          const staysInInput =
            (details.reason === "outside-press" && isInput(event?.target)) ||
            (details.reason === "focus-out" &&
              event !== undefined &&
              "relatedTarget" in event &&
              isInput(event.relatedTarget))
          if (staysInInput) {
            details.cancel()
          } else {
            onOpenChange(next)
          }
        }}
        onOpenChangeComplete={(next) => {
          if (!next) {
            setPicksDay(false)
          }
        }}
      >
        <PopoverContent
          className="timer-times"
          anchor=".timer-duration input"
          align="end"
          sideOffset={8}
          initialFocus="none"
          finalFocus={() => inputRef.current}
        >
          <PopoverTitle className="visually-hidden">
            Start, stop and day
          </PopoverTitle>
          {error && (
            <p className="entry-error" role="alert">
              {error}
            </p>
          )}
          <div className="timer-times-row">
            <Field>
              <FieldLabel>Start</FieldLabel>
              <TimeInput
                hourCycle={24}
                locale="en-US"
                value={start}
                onValueChange={(next) =>
                  onChange(withTimes(draft, { start: next }, now))
                }
              />
            </Field>
            <Field>
              <FieldLabel>Stop</FieldLabel>
              <TimeInput
                hourCycle={24}
                locale="en-US"
                value={stop}
                onValueChange={(next) =>
                  onChange(withTimes(draft, { stop: next }, now))
                }
              />
            </Field>
          </div>
          <Collapsible open={picksDay} onOpenChange={setPicksDay}>
            <CollapsibleTrigger
              className="timer-day"
              aria-label={`Day: ${describeDay(day).compact}`}
            >
              <Icon name="calendar" />
              {describeDay(day).compact}
              <Icon name="down" />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <Calendar
                fixedWeeks
                locale="en-US"
                weekStartsOn={1}
                max={dayKey(now)}
                today={dayKey(now)}
                value={day}
                onValueChange={(next) => {
                  if (typeof next === "string") {
                    onChange(withTimes(draft, { day: next }, now))
                  }
                }}
              >
                <CalendarPrevious>
                  <Icon name="previous" />
                </CalendarPrevious>
                <CalendarHeading />
                <CalendarNext>
                  <Icon name="next" />
                </CalendarNext>
                <CalendarGrid />
              </Calendar>
            </CollapsiblePanel>
          </Collapsible>
        </PopoverContent>
      </Popover>
    </div>
  )
}
