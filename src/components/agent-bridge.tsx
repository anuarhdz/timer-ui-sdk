"use client"

import { useEffect } from "react"

import { createAgent, registerTools } from "@ui-sdk/react/agent"
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  createConfirm,
} from "@ui-sdk/react/alert-dialog"

const confirm = createConfirm<{ effect: string }>()

let agent: ReturnType<typeof createAgent> | undefined

/** One bridge per page. It has no way to be taken down, so it's kept. */
export const getAgent = () =>
  (agent ??= createAgent({
    allow: (step, { signal }) => {
      // Every entry shares one context menu, so an agent can't tell whose it
      // is. It can open the entry itself instead.
      if (step.component === "menu") {
        return false
      }
      // Whatever `data-agent-confirm` marks waits for the person's answer.
      return step.confirm ? confirm({ effect: step.confirm }, { signal }) : true
    },
  }))

/** Lets the browser's agent use the page, and asks the person when it must. */
export function AgentBridge() {
  useEffect(
    // The bridge already asked by the time this `allow` runs.
    () => registerTools(getAgent(), { allow: () => true }),
    []
  )

  return (
    <AlertDialog controller={confirm.controller}>
      <AlertDialogBackdrop />
      {/* Hidden from the agent, so it can't answer for the person. */}
      <AlertDialogContent<{ effect: string }>
        className="agent-confirm"
        data-agent-hidden
      >
        {({ payload }) => (
          <>
            <AlertDialogTitle>Allow the agent to do this?</AlertDialogTitle>
            <AlertDialogDescription>{payload?.effect}</AlertDialogDescription>
            <div className="entry-actions">
              <AlertDialogClose>Deny</AlertDialogClose>
              <AlertDialogClose value="confirm" data-variant="solid">
                Allow
              </AlertDialogClose>
            </div>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}
