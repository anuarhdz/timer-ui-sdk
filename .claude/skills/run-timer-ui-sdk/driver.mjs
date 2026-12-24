#!/usr/bin/env node
// Drives the running app in a headless Chromium: one command per line on stdin.
// Every run starts with an empty browser profile. See SKILL.md for the commands.
import { existsSync, mkdirSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { createInterface } from "node:readline"

import { chromium } from "playwright-core"

const URL_ = process.env.APP_URL ?? "http://localhost:4179/"
const SHOTS = path.resolve(process.env.SHOTS ?? ".cloudflare/shots")
const STORAGE_KEY = "timer-ui-sdk:entries"
const TIMEOUT = 10_000

/** The matching Chromium, or else any that Playwright or the system has. */
function findChromium() {
  if (process.env.CHROMIUM_PATH) {
    return process.env.CHROMIUM_PATH
  }
  if (existsSync(chromium.executablePath())) {
    return chromium.executablePath()
  }
  const caches = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    "/ms-playwright",
    path.join(homedir(), ".cache/ms-playwright"),
    path.join(homedir(), "Library/Caches/ms-playwright"),
  ]
  const binaries = [
    "chrome-linux/chrome",
    "chrome-linux64/chrome",
    "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
  ]
  const cached = caches
    .filter((dir) => dir && existsSync(dir))
    .flatMap((dir) =>
      readdirSync(dir)
        .filter((name) => /^chromium-\d+$/.test(name))
        .toSorted((a, b) => Number(b.slice(9)) - Number(a.slice(9)))
        .flatMap((name) => binaries.map((file) => path.join(dir, name, file)))
    )
  const system = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ]
  const found = [...cached, ...system].find((file) => existsSync(file))
  if (!found) {
    throw new Error("No Chromium found. See Prerequisites in SKILL.md.")
  }
  return found
}

const browser = await chromium.launch({
  executablePath: findChromium(),
  // Containers run as root, where Chromium's sandbox can't start.
  args: process.getuid?.() === 0 ? ["--no-sandbox"] : [],
})
const page = await browser.newPage({ viewport: { width: 1400, height: 850 } })
page.setDefaultTimeout(TIMEOUT)

const errors = []
page.on("pageerror", (error) => errors.push(error.message))
page.on("console", (message) => {
  if (message.type() === "error") {
    errors.push(message.text())
  }
})

/** The server sends no calendar, so its days mean the app has hydrated. */
const ready = () => page.locator(".calendar-day").first().waitFor()

const entries = () =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "[]"),
    STORAGE_KEY
  )

/** The middle of an element, for presses that need real coordinates. */
async function middleOf(selector) {
  const target = page.locator(selector).first()
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const commands = {
  async nav(url) {
    await page.goto(new URL(url || "/", URL_).href)
    await ready()
  },
  /** `add Design review | 10:00 | 11:30 | -1`: saves an entry and reloads. */
  async add(text) {
    const [description, start, end, day = "0"] = text
      .split("|")
      .map((part) => part.trim())
    await page.evaluate(
      ([key, ...entry]) => {
        const at = (time) => {
          const [hours, minutes] = time.split(":").map(Number)
          const date = new Date()
          date.setDate(date.getDate() + Number(entry[3]))
          return date.setHours(hours, minutes, 0, 0)
        }
        const saved = JSON.parse(localStorage.getItem(key) ?? "[]")
        saved.push({
          id: crypto.randomUUID(),
          description: entry[0],
          start: at(entry[1]),
          end: entry[2] ? at(entry[2]) : null,
        })
        localStorage.setItem(key, JSON.stringify(saved))
      },
      [STORAGE_KEY, description, start, end, day]
    )
    await page.reload()
    await ready()
  },
  click: (selector) => page.locator(selector).first().click(),
  rightclick: (selector) =>
    page.locator(selector).first().click({ button: "right" }),
  /** The calendar opens at the current time, so other hours are out of view. */
  show: (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => element.scrollIntoView({ block: "center" })),
  /** `drag 0 50 <selector>`: a real mouse drag by that many pixels. */
  async drag(text) {
    const [, dx, dy, selector] = text.match(/^(-?\d+)\s+(-?\d+)\s+(.+)$/)
    const { x, y } = await middleOf(selector)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + Number(dx), y + Number(dy), { steps: 5 })
    await page.mouse.up()
  },
  /** `fill <selector> = <text>` */
  async fill(text) {
    const at = text.lastIndexOf(" = ")
    await page.locator(text.slice(0, at)).first().fill(text.slice(at + 3))
  },
  press: (key) => page.keyboard.press(key),
  wait: (selector) => page.locator(selector).first().waitFor(),
  gone: (selector) =>
    page.locator(selector).first().waitFor({ state: "hidden" }),
  async size(text) {
    const [width, height] = text.split(/[ x]/).map(Number)
    await page.setViewportSize({ width, height })
  },
  theme: (colorScheme) => page.emulateMedia({ colorScheme }),
  /** `count 3`: fails unless exactly that many entries are saved. */
  async count(expected) {
    const { length } = await entries()
    if (length !== Number(expected)) {
      throw new Error(`expected ${expected} saved entries, found ${length}`)
    }
  },
  entries: async () => JSON.stringify(await entries(), null, 2),
  eval: async (code) => JSON.stringify(await page.evaluate(code)),
  async ss(name) {
    mkdirSync(SHOTS, { recursive: true })
    const file = path.join(SHOTS, `${name || "screenshot"}.png`)
    await page.screenshot({ path: file })
    return file
  },
  /** Fails if the page logged an error or threw since the last check. */
  errors() {
    if (errors.length > 0) {
      throw new Error(errors.splice(0).join("\n"))
    }
    return "none"
  },
}

try {
  for await (const line of createInterface({ input: process.stdin })) {
    const [, name, rest] = line.trim().match(/^(\S*)\s*(.*)$/)
    if (!name || name.startsWith("#")) {
      continue
    }
    if (!Object.hasOwn(commands, name)) {
      throw new Error(`unknown command: ${name}`)
    }
    try {
      const result = await commands[name](rest)
      console.log(`ok ${line.trim()}${result ? `\n${result}` : ""}`)
    } catch (error) {
      await commands.ss("failure").catch(() => {})
      throw new Error(`FAILED ${line.trim()}\n${error.message}`)
    }
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await browser.close()
}
