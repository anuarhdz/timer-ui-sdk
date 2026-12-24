import { cleanup } from "@testing-library/react"
import { afterEach, beforeEach } from "vite-plus/test"

declare global {
  var __UI_SDK_STRICT__: boolean | undefined
}
globalThis.__UI_SDK_STRICT__ = true

// What jsdom leaves out and popups need.
HTMLElement.prototype.showPopover = () => {}
HTMLElement.prototype.hidePopover = () => {}
Element.prototype.getAnimations = () => []
Element.prototype.scrollIntoView = () => {}
Element.prototype.checkVisibility = () => true
document.elementFromPoint = () => null
document.elementsFromPoint = () => []
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (!("CSS" in globalThis)) {
  Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
}
document.head.append(
  Object.assign(document.createElement("style"), {
    textContent: "[popover] { display: block !important }",
  })
)

// jsdom has no layout, so tests choose the screen size.
export const screenSize = { narrow: false }
window.matchMedia = (query) =>
  Object.assign(new EventTarget(), {
    matches: screenSize.narrow,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
  })

beforeEach(() => {
  localStorage.clear()
  screenSize.narrow = false
})
afterEach(cleanup)
