"use client"

import { createParts } from "@ui-sdk/react/primitive"

import { weekCalendar } from "./week-calendar"

const {
  Root: CalendarRoot,
  Day: CalendarDay,
  Entry: CalendarEntry,
} = createParts(weekCalendar, { root: "div", day: "div", entry: "div" })

export { CalendarDay, CalendarEntry, CalendarRoot }
