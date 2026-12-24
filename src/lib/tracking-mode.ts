import { createLocalStorage, createPreference } from "@ui-sdk/core"

/** Whether the bar times what's happening now, or logs what's already done. */
export const trackingMode = createPreference({
  values: ["timer", "manual"],
  defaultValue: "timer",
  attribute: "data-tracking-mode",
  storage: createLocalStorage("timer-ui-sdk:tracking-mode"),
})
