"use client"

import { useRef, useState } from "react"

import { Button } from "@ui-sdk/react/button"
import { Field, FieldLabel } from "@ui-sdk/react/field"
import { Input } from "@ui-sdk/react/input"
import { Switch, SwitchThumb } from "@ui-sdk/react/switch"

import { elapsed } from "../lib/entries"
import type { TimeEntry } from "../lib/entries"
import { EMPTY_DRAFT, spanOf } from "../lib/manual-draft"
import { formatElapsed } from "../lib/time"
import { DurationField } from "./duration-field"

type Mode = "timer" | "manual"

type TimerBarProps = {
  running: TimeEntry | undefined
  description: string
  now: number
  mode: Mode
  onModeChange: (mode: Mode) => void
  onStart: () => void
  onStop: () => void
  onLog: (span: { start: number; end: number }) => void
  onDescriptionChange: (description: string) => void
}

export function TimerBar({
  running,
  description,
  now,
  mode,
  onModeChange,
  onStart,
  onStop,
  onLog,
  onDescriptionChange,
}: TimerBarProps) {
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [error, setError] = useState("")
  const [showsTimes, setShowsTimes] = useState(false)
  const durationInput = useRef<HTMLInputElement>(null)

  // A running timer keeps its clock and stop button, whichever mode is picked.
  const logging = mode === "manual" && !running
  const prompt = logging ? "What have you done?" : "What are you working on?"

  const log = () => {
    const span = spanOf(draft, Date.now())
    if (span) {
      onLog(span)
      setDraft(EMPTY_DRAFT)
      setShowsTimes(false)
      return
    }
    setError(
      draft.times && !draft.duration.trim()
        ? "Set a start, and a stop after it."
        : "Enter up to 24 hours, like 1:30, 90m or 1.5h."
    )
    setShowsTimes(true)
    durationInput.current?.focus()
  }

  return (
    <form
      className="timer-bar"
      aria-label="Timer"
      data-running={running ? "" : undefined}
      onSubmit={(event) => {
        event.preventDefault()
        if (logging) {
          log()
        } else if (!running) {
          onStart()
        }
      }}
    >
      <Field className="timer-description">
        <FieldLabel className="visually-hidden">{prompt}</FieldLabel>
        <Input
          autoComplete="off"
          placeholder={prompt}
          value={description}
          onValueChange={onDescriptionChange}
        />
      </Field>
      {logging ? (
        <DurationField
          draft={draft}
          now={now}
          error={error}
          open={showsTimes}
          inputRef={durationInput}
          onOpenChange={setShowsTimes}
          onChange={(next) => {
            setDraft(next)
            setError("")
          }}
        />
      ) : (
        <span className="timer-elapsed" role="timer" aria-label="Elapsed time">
          {formatElapsed(running ? elapsed(running, now) : 0)}
        </span>
      )}
      <Button
        type={logging ? "submit" : "button"}
        className="timer-toggle"
        data-variant="solid"
        onClick={(event) => {
          if (!logging) {
            // Stopping can turn this into a submit button during its own click.
            event.preventDefault()
            if (running) {
              onStop()
            } else {
              onStart()
            }
          }
        }}
      >
        {running ? "Stop timer" : logging ? "Log time" : "Start timer"}
      </Button>
      <label className="timer-mode">
        Timer
        <Switch
          checked={!logging}
          disabled={running !== undefined}
          onCheckedChange={(checked) => {
            setError("")
            setShowsTimes(false)
            onModeChange(checked ? "timer" : "manual")
          }}
        >
          <SwitchThumb />
        </Switch>
      </label>
    </form>
  )
}
