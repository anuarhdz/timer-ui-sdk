import {
  createChange,
  createSpans,
  definePrimitive,
  spansMessage,
} from "@ui-sdk/core"
import type {
  ChangeDetails,
  SpanAction,
  SpansDraft,
  SpansReason,
} from "@ui-sdk/core"

import {
  NEW_ENTRY_MINUTES,
  SNAP_MINUTES,
  describeSegment,
  lanesFor,
  snapSegment,
  visibleSpan,
} from "../lib/entries"
import type { Segment } from "../lib/entries"
import { createId } from "../lib/id"
import { DAY_MINUTES } from "../lib/time"

type SegmentsChangeDetails = ChangeDetails<SpansReason> & {
  id: string
  action: SpanAction
}

type WeekCalendarOptions = {
  segments?: Array<Segment>
  onSegmentsChange?: (
    value: Array<Segment>,
    details: SegmentsChangeDetails
  ) => void
  /** Runs when someone presses a block to see or edit it. */
  onSegmentPress?: (segment: Segment) => void
}

type WeekCalendarState = {
  segments: Array<Segment>
  draft: SpansDraft<Segment> | null
}

/** Less than half a step on the grid, so nobody means to move a block by it. */
const CLICK_SLOP = 6

const weekCalendar = definePrimitive({
  name: "week-calendar",
  options: {
    segments: "value",
    onSegmentsChange: "callback",
    onSegmentPress: "callback",
  },
  controlled: ["segments"],
  state: (options: WeekCalendarOptions): WeekCalendarState => ({
    segments: options.segments ?? [],
    draft: null,
  }),
  sync: (options) =>
    options.segments === undefined ? {} : { segments: options.segments },
  api: (context) => {
    const change = createChange(context)
    const find = (id: string) =>
      context.store.get().segments.find((segment) => segment.id === id)
    // Where the last edit landed, for what screen readers hear.
    let landed: Segment | undefined
    let pressedAt = { x: 0, y: 0 }

    /** A hand moves a little as it clicks, which `createSpans` calls a drag. */
    const isClick = (
      details: { reason: SpansReason; action: SpanAction; event?: Event },
      before: Segment,
      after: Segment
    ) =>
      details.reason === "drag" &&
      details.action !== "draw" &&
      ((after.track === before.track &&
        after.start === before.start &&
        after.end === before.end) ||
        (details.event !== undefined &&
          "clientX" in details.event &&
          "clientY" in details.event &&
          Math.hypot(
            Number(details.event.clientX) - pressedAt.x,
            Number(details.event.clientY) - pressedAt.y
          ) < CLICK_SLOP))

    const spans = createSpans<WeekCalendarState, Segment>(context, {
      key: "segments",
      draft: "draft",
      set: (value, details) => {
        const before = find(details.id)
        const after = value.find((segment) => segment.id === details.id)
        if (before && after && isClick(details, before, after)) {
          context.options().onSegmentPress?.(before)
          return false
        }
        const next = value.map((segment) =>
          before && segment.id === details.id
            ? snapSegment(segment, before, details.action)
            : segment
        )
        landed = next.find((segment) => segment.id === details.id)
        return change("segments", next, details)
      },
      min: () => 0,
      max: () => DAY_MINUTES,
      step: () => SNAP_MINUTES,
      size: () => NEW_ENTRY_MINUTES,
      disabled: (segment) => segment.locked,
      label: describeSegment,
      message: ({ type, span, label }) =>
        spansMessage({
          type,
          span,
          label:
            type !== "cancel" && landed?.id === span.id
              ? describeSegment(landed)
              : label,
        }),
      create: (span) => {
        const id = createId()
        return {
          ...span,
          id,
          entryId: id,
          title: "",
          running: false,
          locked: false,
        }
      },
    })

    return {
      spans,
      pressEntry(event: PointerEvent, id: string) {
        pressedAt = { x: event.clientX, y: event.clientY }
        spans.spanPointerdown(event, id)
      },
      items: () =>
        context.store.get().segments.map((segment) => ({
          value: segment.id,
          label: describeSegment(segment),
        })),
      openEntry(id: string) {
        const segment = find(id)
        if (segment) {
          context.options().onSegmentPress?.(segment)
        }
      },
    }
  },
  slots: (slot) => ({
    root: slot<object, { segments: Array<Segment> }>({
      role: "group",
      state: (state, { api }) => ({ segments: api.spans.spans(state) }),
    }),
    day: slot<{ value: string }>({
      role: "group",
      props: { value: "string" },
      on: {
        pointerdown: (event, { api, key }) =>
          api.spans.trackPointerdown(event, key),
      },
      bind: (el, { api, key }) => api.spans.bindTrack(el, key),
    }),
    entry: slot<{ value: string }>({
      role: "button",
      focus: "tab-stop",
      props: { value: "string" },
      attrs: (state, { api, key }) => {
        const segments = api.spans.spans(state)
        const segment = segments.find((other) => other.id === key)
        if (!segment) {
          return {}
        }
        const lanes = lanesFor(
          segments.filter((other) => other.track === segment.track)
        )
        return {
          tabindex: "0",
          "aria-haspopup": "dialog",
          "aria-label": describeSegment(segment),
          "data-running": segment.running ? "" : undefined,
          "data-locked": segment.locked ? "" : undefined,
          ...api.spans.spanAttrs(state, key),
          style: api.spans.spanStyle(visibleSpan(segment), lanes.get(key)),
        }
      },
      press: ({ api, key }) => api.openEntry(key),
      on: {
        pointerdown: (event, { api, key }) => api.pressEntry(event, key),
        keydown: (event, { api, key }) => {
          api.spans.keydown(event, key)
        },
      },
      bind: (el, { api, key }) => api.spans.bindSpan(el, key),
    }),
  }),
  agent: {
    actions: ["openEntry"],
    items: (api) => api.items(),
  },
})

export { weekCalendar, type SegmentsChangeDetails, type WeekCalendarOptions }
