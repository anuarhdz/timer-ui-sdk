import { createFileRoute } from "@tanstack/react-router"

import { AgentBridge } from "../components/agent-bridge"
import { TimeTracker } from "../components/time-tracker"

export const Route = createFileRoute("/")({ component: Home })

function Home() {
  return (
    <>
      <TimeTracker />
      <AgentBridge />
    </>
  )
}
