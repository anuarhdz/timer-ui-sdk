"use client"

import { Button } from "@ui-sdk/react/button"
import { Field, FieldLabel } from "@ui-sdk/react/field"
import { Input } from "@ui-sdk/react/input"

import { elapsed } from "../lib/entries"
import type { TimeEntry } from "../lib/entries"
import { formatElapsed } from "../lib/time"

type TimerBarProps = {
  running: TimeEntry | undefined
  description: string
  now: number
  onStart: () => void
  onStop: () => void
  onDescriptionChange: (description: string) => void
}

export function TimerBar({
  running,
  description,
  now,
  onStart,
  onStop,
  onDescriptionChange,
}: TimerBarProps) {
  return (
    <form
      className="timer-bar"
      aria-label="Timer"
      data-running={running ? "" : undefined}
      onSubmit={(event) => {
        event.preventDefault()
        if (!running) {
          onStart()
        }
      }}
    >
      <Field className="timer-description">
        <FieldLabel className="visually-hidden">
          What are you working on?
        </FieldLabel>
        <Input
          autoComplete="off"
          placeholder="What are you working on?"
          value={description}
          onValueChange={onDescriptionChange}
        />
      </Field>
      <span className="timer-elapsed" role="timer" aria-label="Elapsed time">
        {formatElapsed(running ? elapsed(running, now) : 0)}
      </span>
      <Button
        type="button"
        className="timer-toggle"
        data-variant="solid"
        onClick={running ? onStop : onStart}
      >
        {running ? "Stop timer" : "Start timer"}
      </Button>
    </form>
  )
}
