import { app } from "electron"
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

/**
 * Launch at login. Electron handles it on Windows and macOS; on Linux it does
 * nothing, so Polish writes the freedesktop autostart entry every desktop
 * reads, ~/.config/autostart/polish.desktop.
 *
 * Linux can't say whether the app was opened at login either, so the entry
 * passes a flag Polish looks for.
 */

const isLinux = process.platform === "linux"
const AUTOSTART_FLAG = "--autostart"

function autostartFile() {
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")
  return join(config, "autostart", "polish.desktop")
}

/** The AppImage itself when running from one: its mount point changes every launch. */
function executable() {
  return process.env.APPIMAGE || process.execPath
}

/** Quoted for Exec=: ", `, $ and \ escaped inside the quotes, then every \ doubled for the string. */
function quoteExec(path: string) {
  return `"${path.replace(/(["`$\\])/g, "\\$1")}"`.replace(/\\/g, "\\\\")
}

export function setLaunchAtLogin(on: boolean) {
  if (!isLinux) {
    app.setLoginItemSettings({ openAtLogin: on })
    return
  }
  const file = autostartFile()
  try {
    if (!on) {
      rmSync(file, { force: true })
      return
    }
    mkdirSync(join(file, ".."), { recursive: true })
    writeFileSync(
      file,
      [
        "[Desktop Entry]",
        "Type=Application",
        "Name=Polish",
        "Comment=Rewrite selected text in any app with a keyboard shortcut",
        `Exec=${quoteExec(executable())} ${AUTOSTART_FLAG}`,
        "Terminal=false",
        "X-GNOME-Autostart-enabled=true",
        "",
      ].join("\n"),
    )
  } catch (error) {
    console.error("Could not update the autostart entry", error)
  }
}

/**
 * Rewrites the Linux entry at startup when it is on: an AppImage that was
 * moved, or replaced by an update under a new name, would otherwise leave it
 * pointing at nothing.
 */
export function refreshLaunchAtLogin(on: boolean) {
  if (isLinux && (on || existsSync(autostartFile()))) setLaunchAtLogin(on)
}

export function openedAtLogin(): boolean {
  if (isLinux) return process.argv.includes(AUTOSTART_FLAG)
  return app.getLoginItemSettings().wasOpenedAtLogin
}
