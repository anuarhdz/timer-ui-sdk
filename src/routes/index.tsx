import { createFileRoute } from "@tanstack/react-router"

import { TimeTracker } from "../components/time-tracker"

export const Route = createFileRoute("/")({ component: TimeTracker })
