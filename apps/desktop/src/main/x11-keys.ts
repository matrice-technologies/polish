import type Koffi from "koffi"

/**
 * Key presses on Linux, through the X server's XTest extension, the way
 * xdotool does it. uiohook-napi's keyTap posts nothing at all on X11, so copy
 * and paste never reached the other app.
 *
 * libX11 and libXtst are part of every X11 desktop (the .deb depends on them),
 * and koffi calls them without anything to compile. Loaded on first use, and
 * only on Linux.
 */

type Display = unknown

interface Xlib {
  display: Display
  keysymToKeycode: (display: Display, keysym: number) => number
  fakeKeyEvent: (display: Display, keycode: number, isPress: number, delay: number) => number
  flush: (display: Display) => number
  queryKeymap: (display: Display, keys: Buffer) => number
}

let xlib: Xlib | null = null

/** POLISH_DEBUG_KEYS=1 logs every key event Polish sends and what it waits for. */
const debug: (...args: unknown[]) => void = process.env.POLISH_DEBUG_KEYS ? (...a) => console.log("[x11-keys]", ...a) : () => {}

function load(): Xlib {
  if (xlib) return xlib
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const koffi = require("koffi") as typeof Koffi
  const x11 = koffi.load("libX11.so.6")
  const xtst = koffi.load("libXtst.so.6")
  const openDisplay = x11.func("void *XOpenDisplay(const char *name)")
  const display = openDisplay(null)
  if (!display) throw new Error("Couldn't connect to the X server. Polish needs an X11 session.")
  xlib = {
    display,
    keysymToKeycode: x11.func("uint8_t XKeysymToKeycode(void *display, unsigned long keysym)"),
    fakeKeyEvent: xtst.func("int XTestFakeKeyEvent(void *display, unsigned int keycode, int is_press, unsigned long delay)"),
    flush: x11.func("int XFlush(void *display)"),
    queryKeymap: x11.func("int XQueryKeymap(void *display, void *keys)"),
  }
  return xlib
}

/** X keysyms for the keys Polish presses or lets go of. */
export const X_KEYSYM = {
  c: 0x0063,
  v: 0x0076,
  x: 0x0078,
  ControlL: 0xffe3,
  ControlR: 0xffe4,
  ShiftL: 0xffe1,
  ShiftR: 0xffe2,
  AltL: 0xffe9,
  AltR: 0xffea,
  SuperL: 0xffeb,
  SuperR: 0xffec,
} as const

function send(events: Array<[keysym: number, press: boolean]>) {
  const { display, keysymToKeycode, fakeKeyEvent, flush } = load()
  for (const [keysym, press] of events) {
    const keycode = keysymToKeycode(display, keysym)
    const sent = keycode ? fakeKeyEvent(display, keycode, press ? 1 : 0, 0) : 0
    debug(press ? "press" : "release", `keysym 0x${keysym.toString(16)} keycode ${keycode} -> ${sent}`)
  }
  flush(display)
}

/** Presses `key` with Ctrl held: Ctrl+C, Ctrl+V or Ctrl+X. */
export function x11TapWithControl(key: "c" | "v" | "x") {
  send([
    [X_KEYSYM.ControlL, true],
    [X_KEYSYM[key], true],
    [X_KEYSYM[key], false],
    [X_KEYSYM.ControlL, false],
  ])
}

/** Lets go of keys the person is still holding from the shortcut, as far as X is concerned. */
export function x11Release(keysyms: number[]) {
  send(keysyms.map((keysym) => [keysym, false]))
}

const MODIFIER_KEYSYMS = [
  X_KEYSYM.ControlL,
  X_KEYSYM.ControlR,
  X_KEYSYM.ShiftL,
  X_KEYSYM.ShiftR,
  X_KEYSYM.AltL,
  X_KEYSYM.AltR,
  X_KEYSYM.SuperL,
  X_KEYSYM.SuperR,
  0xfe03, // ISO_Level3_Shift, AltGr
]

/**
 * A global shortcut on X11 is a key grab: from the moment its key goes down
 * until it comes back up, the X server sends every key event to Polish, so a
 * Ctrl+C pressed in that window would come straight back. Waits until only
 * modifiers are held (those Polish lets go of itself), or gives up after
 * `timeoutMs`.
 */
export async function x11WaitForShortcutRelease(timeoutMs = 1500) {
  const { display, keysymToKeycode, queryKeymap } = load()
  const modifiers = new Set(MODIFIER_KEYSYMS.map((keysym) => keysymToKeycode(display, keysym)))
  const keys = Buffer.alloc(32)
  const started = Date.now()
  while (Date.now() < started + timeoutMs) {
    queryKeymap(display, keys)
    let held = false
    for (let keycode = 8; keycode < 256 && !held; keycode++) {
      held = (keys[keycode >> 3] & (1 << (keycode & 7))) !== 0 && !modifiers.has(keycode)
    }
    if (!held) return debug(`shortcut key released after ${Date.now() - started} ms`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  debug(`still held after ${timeoutMs} ms, going ahead`)
}
