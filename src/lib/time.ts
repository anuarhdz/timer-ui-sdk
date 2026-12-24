/** A local calendar day, like `2026-12-24`. */
export type DayKey = string

export const DAY_MINUTES = 24 * 60

const pad = (value: number) => String(value).padStart(2, "0")

export function dayKey(time: number): DayKey {
  const date = new Date(time)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The moment a wall clock reads `minutes` past midnight on `day`. */
export function atMinute(day: DayKey, minutes: number): number {
  const [year, month, date] = day.split("-").map(Number)
  return new Date(year, month - 1, date, 0, minutes).getTime()
}

export function addDays(day: DayKey, amount: number): DayKey {
  const [year, month, date] = day.split("-").map(Number)
  return dayKey(new Date(year, month - 1, date + amount).getTime())
}

export function dayBounds(day: DayKey): { start: number; end: number } {
  return { start: atMinute(day, 0), end: atMinute(addDays(day, 1), 0) }
}

/** The seven days of the week that holds `day`, Monday first. */
export function weekOf(day: DayKey): Array<DayKey> {
  const weekday = new Date(atMinute(day, 0)).getDay()
  const monday = addDays(day, -((weekday + 6) % 7))
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/** Where `time` falls on `day` in wall clock minutes, kept within the day. */
export function minuteOfDay(time: number, day: DayKey): number {
  const { start, end } = dayBounds(day)
  if (time <= start) {
    return 0
  }
  if (time >= end) {
    return DAY_MINUTES
  }
  const date = new Date(time)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

export function formatMinute(minutes: number): string {
  const whole = Math.floor(minutes)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** A duration as `h:mm:ss`. */
export function formatElapsed(duration: number): string {
  const seconds = Math.max(0, Math.floor(duration / 1000))
  return `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}

/** A duration as `h:mm`. */
export function formatTotal(duration: number): string {
  const minutes = Math.max(0, Math.floor(duration / 60_000))
  return `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`
}

/**
 * Reads `1:30`, `90m`, `1.5h` or `1h 30m`, up to a day. A bare number is
 * `null`, since it could mean hours or minutes.
 */
export function parseDuration(text: string): number | null {
  const value = text.trim().toLowerCase().replace(",", ".")
  const clockTime = /^(\d{1,2}):([0-5]\d)$/.exec(value)
  const units = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/.exec(value)
  const match = clockTime ?? units
  if (!match) {
    return null
  }
  const minutes = Math.round(Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0))
  return minutes > 0 && minutes <= DAY_MINUTES ? minutes * 60_000 : null
}

/** The local time a TimeInput takes, like `09:30`. */
export function toTime(time: number): string {
  const date = new Date(time)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** The local date and time a DateInput takes, like `2026-12-24T09:30`. */
export function toInputValue(time: number): string {
  return `${dayKey(time)}T${toTime(time)}`
}

export function fromInputValue(value: string): number {
  return new Date(value).getTime()
}

const LOCALE = "en-US"
const weekdayLong = new Intl.DateTimeFormat(LOCALE, { weekday: "long" })
const weekdayShort = new Intl.DateTimeFormat(LOCALE, { weekday: "short" })
const fullDay = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  month: "long",
  day: "numeric",
})
const compactDay = new Intl.DateTimeFormat(LOCALE, {
  month: "short",
  day: "numeric",
})
const range = new Intl.DateTimeFormat(LOCALE, {
  month: "short",
  day: "numeric",
  year: "numeric",
})

export function describeDay(day: DayKey) {
  const time = atMinute(day, 0)
  return {
    weekday: weekdayLong.format(time),
    short: weekdayShort.format(time),
    full: fullDay.format(time),
    compact: compactDay.format(time),
    date: Number(day.slice(-2)),
  }
}

export function formatRange(days: ReadonlyArray<DayKey>): string {
  return range.formatRange(
    atMinute(days[0], 0),
    atMinute(days.at(-1) ?? days[0], 0)
  )
}
