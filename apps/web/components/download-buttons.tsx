"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { Download } from "lucide-react"

import { GITHUB_URL } from "@/lib/app"
import { cn } from "@/lib/utils"

export interface DownloadLinks {
  version: string
  windows: string | null
  macArm64: string | null
  macX64: string | null
  linuxAppImage: string | null
  linuxDeb: string | null
}

export type Os = "windows" | "mac" | "linux" | "other"

/** Phones, tablets and Chromebooks are "other": there is nothing to install there. */
function detectOs(): Os {
  const ua = navigator.userAgent
  if (/Android|CrOS|iPhone|iPad|iPod/.test(ua)) return "other"
  if (/Windows/.test(ua)) return "windows"
  // iPadOS asks for desktop pages as a Mac; only it has a touch screen.
  if (/Macintosh|Mac OS X/.test(ua)) return navigator.maxTouchPoints > 1 ? "other" : "mac"
  if (/Linux|X11/.test(ua)) return "linux"
  return "other"
}

type Visitor = { os: Os; intelMac: boolean }

const SERVER_VISITOR: Visitor = { os: "other", intelMac: false }
let visitor: Visitor | null = null
const listeners = new Set<() => void>()

type UaData = { getHighEntropyValues(hints: string[]): Promise<{ architecture?: string }> }

/**
 * Detected once per page. Browsers don't say which chip a Mac has, except
 * Chromium's client hints, asked for here; everywhere else a Mac gets the
 * Apple Silicon build, which every Mac sold since 2023 runs.
 */
function getVisitor(): Visitor {
  if (visitor) return visitor
  visitor = { os: detectOs(), intelMac: false }
  const uaData = (navigator as Navigator & { userAgentData?: UaData }).userAgentData
  if (visitor.os === "mac" && uaData) {
    void uaData
      .getHighEntropyValues(["architecture"])
      .then(({ architecture }) => {
        if (architecture !== "x86") return
        visitor = { os: "mac", intelMac: true }
        for (const listener of listeners) listener()
      })
      .catch(() => {})
  }
  return visitor
}

/** The visitor's OS; the server renders the neutral version and hydration picks. */
export function useVisitor(): Visitor {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    getVisitor,
    () => SERVER_VISITOR,
  )
}

/** The one file to offer this visitor first, or null to send them to /download. */
export function useRecommendedDownload(links: DownloadLinks | null): { href: string; label: string } | null {
  const { os, intelMac } = useVisitor()
  if (!links) return null
  if (os === "windows" && links.windows) return { href: links.windows, label: "Download for Windows" }
  if (os === "mac" && intelMac && links.macX64) return { href: links.macX64, label: "Download for Mac (Intel)" }
  if (os === "mac" && links.macArm64) return { href: links.macArm64, label: "Download for Mac" }
  if (os === "linux" && links.linuxAppImage) return { href: links.linuxAppImage, label: "Download for Linux" }
  return null
}

const bigButton =
  "inline-flex h-14 items-center justify-center gap-3 rounded-2xl px-7 text-lg font-semibold transition-all hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-8px_rgb(59_130_246/0.6)] active:translate-y-0"

/**
 * Discord-style calls to action: a white "Download for <your OS>" and a blue
 * "View on GitHub", with every other platform as a quiet link beneath. A
 * visitor on a phone, or anything unrecognised, gets the download page.
 */
export function DownloadButtons({
  links,
  className,
  align = "center",
}: {
  links: DownloadLinks | null
  className?: string
  align?: "center" | "start"
}) {
  const primary = useRecommendedDownload(links)

  const others = links
    ? ([
        links.windows && { href: links.windows, label: "Windows" },
        links.macArm64 && { href: links.macArm64, label: "macOS (Apple Silicon)" },
        links.macX64 && { href: links.macX64, label: "macOS (Intel)" },
        links.linuxAppImage && { href: links.linuxAppImage, label: "Linux (AppImage)" },
        links.linuxDeb && { href: links.linuxDeb, label: "Linux (.deb)" },
      ].filter(Boolean) as { href: string; label: string }[])
    : []

  return (
    <div className={cn("flex flex-col gap-4", align === "center" ? "items-center" : "items-start", className)}>
      <div className={cn("flex flex-wrap gap-4", align === "center" && "justify-center")}>
        {primary ? (
          <a href={primary.href} className={cn(bigButton, "bg-white text-[#0a1440] hover:text-blue-700")}>
            <Download className="size-5" />
            {primary.label}
          </a>
        ) : (
          <Link href="/download" className={cn(bigButton, "bg-white text-[#0a1440] hover:text-blue-700")}>
            <Download className="size-5" />
            Download
          </Link>
        )}
        <a href={GITHUB_URL} className={cn(bigButton, "bg-blue-600 text-white hover:bg-blue-500")}>
          <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
            <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
          </svg>
          View on GitHub
        </a>
      </div>
      {links ? (
        <p className="text-sm text-blue-100/70">
          Version {links.version} for{" "}
          {others.map((o, i) => (
            <span key={o.href}>
              {i > 0 ? (i === others.length - 1 ? " and " : ", ") : null}
              <a href={o.href} className="font-medium text-white underline-offset-4 hover:underline">
                {o.label}
              </a>
            </span>
          ))}
          . Free and open source.
        </p>
      ) : (
        <p className="text-sm text-blue-100/70">The first release is on its way. Check back shortly.</p>
      )}
    </div>
  )
}
