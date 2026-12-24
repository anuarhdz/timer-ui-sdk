"use client"

import { useState } from "react"

import { Button } from "@ui-sdk/react/button"
import { DateInput } from "@ui-sdk/react/date-input"
import { Field, FieldLabel } from "@ui-sdk/react/field"
import { Input } from "@ui-sdk/react/input"
import { PopoverClose, PopoverTitle } from "@ui-sdk/react/popover"

import type { TimeEntry } from "../lib/entries"
import { fromInputValue, toInputValue } from "../lib/time"

type EntryEditorProps = {
  entry: TimeEntry
  onSave: (patch: Partial<Omit<TimeEntry, "id">>) => void
  /** Left out for a new entry, which has nothing to delete yet. */
  onDelete?: () => void
}

/** Keeps the exact time unless the person changed what they see of it. */
const timeFrom = (value: string, original: number) =>
  value === toInputValue(original) ? original : fromInputValue(value)

export function EntryEditor({ entry, onSave, onDelete }: EntryEditorProps) {
  const running = entry.end === null
  const title = !onDelete
    ? "New entry"
    : running
      ? "Edit running entry"
      : "Edit entry"
  const [description, setDescription] = useState(entry.description)
  const [start, setStart] = useState<string | null>(toInputValue(entry.start))
  const [end, setEnd] = useState<string | null>(
    entry.end === null ? null : toInputValue(entry.end)
  )
  const [error, setError] = useState("")

  const save = () => {
    if (!start || (!running && !end)) {
      setError("Enter a full date and time.")
      return
    }
    const nextStart = timeFrom(start, entry.start)
    if (entry.end === null) {
      if (nextStart > Date.now()) {
        setError("A running timer can't start in the future.")
        return
      }
      onSave({ description: description.trim(), start: nextStart })
      return
    }
    const nextEnd = timeFrom(end ?? "", entry.end)
    const unchanged = nextStart === entry.start && nextEnd === entry.end
    if (nextEnd <= nextStart && !unchanged) {
      setError("The end must be after the start.")
      return
    }
    onSave({ description: description.trim(), start: nextStart, end: nextEnd })
  }

  return (
    <>
      <PopoverTitle>{title}</PopoverTitle>
      <form
        className="entry-editor"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <Field>
          <FieldLabel>Entry description</FieldLabel>
          <Input
            autoComplete="off"
            value={description}
            onValueChange={setDescription}
          />
        </Field>
        <Field>
          <FieldLabel>Starts</FieldLabel>
          <DateInput
            granularity="minute"
            hourCycle={24}
            locale="en-US"
            value={start}
            onValueChange={setStart}
          />
        </Field>
        {!running && (
          <Field>
            <FieldLabel>Ends</FieldLabel>
            <DateInput
              granularity="minute"
              hourCycle={24}
              locale="en-US"
              value={end}
              onValueChange={setEnd}
            />
          </Field>
        )}
        {error && (
          <p className="entry-error" role="alert">
            {error}
          </p>
        )}
        <div className="entry-actions">
          {onDelete && (
            <Button
              type="button"
              data-variant="destructive"
              data-agent-confirm={`Deletes ${entry.description || "this entry"}`}
              onClick={onDelete}
            >
              Delete entry
            </Button>
          )}
          <PopoverClose>Cancel</PopoverClose>
          <Button
            type="submit"
            data-variant="solid"
            data-agent-confirm={
              onDelete && `Changes ${entry.description || "this entry"}`
            }
          >
            Save
          </Button>
        </div>
      </form>
    </>
  )
}
