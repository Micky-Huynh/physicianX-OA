"use client"

// Adapted from Magic UI's Pixel Image (MIT, by @dharminnagar): https://magicui.design/docs/components/pixel-image
// Same tiles and timing, but it reveals any content instead of only an image, so text stays real text.
import * as React from "react"

import { cn } from "@/lib/utils"

/** Tiles overlap slightly, so no hairlines show between them. */
const OVERLAP_PX = 0.5

interface PixelRevealProps {
  children: React.ReactNode
  className?: string
  /** Tiles start hidden and appear once this is true. */
  play: boolean
  rows?: number
  cols?: number
  /** Milliseconds each tile takes to fade in. */
  fadeMs?: number
  /** Longest random wait before a tile starts. */
  maxDelayMs?: number
  /** Wait before anything marked data-pixel-content turns from grey to colour. */
  colorDelayMs?: number
}

/** Give it a new mount (or key) to play again. */
function PixelReveal({ children, className, play, ...options }: PixelRevealProps) {
  const [isDone, setIsDone] = React.useState(false)
  return (
    <div className={cn("relative grid", className)}>
      {/* The real content. It holds the space and is what screen readers get, even before the tiles appear. */}
      <div className={cn("grid min-w-0", !isDone && "pointer-events-none opacity-0")}>{children}</div>
      {play && !isDone && (
        <Tiles onDone={() => setIsDone(true)} {...options}>
          {children}
        </Tiles>
      )}
    </div>
  )
}

function Tiles({
  children,
  onDone,
  rows = 6,
  cols = 8,
  fadeMs = 700,
  maxDelayMs = 1000,
  colorDelayMs = 1300,
}: Omit<PixelRevealProps, "play" | "className"> & { onDone: () => void }) {
  const [delays] = React.useState(() =>
    Array.from({ length: rows * cols }, () => Math.random() * maxDelayMs)
  )
  const finish = React.useEffectEvent(onDone)
  const totalMs = Math.max(maxDelayMs, colorDelayMs) + fadeMs

  React.useEffect(() => {
    const timer = setTimeout(() => finish(), totalMs)
    return () => clearTimeout(timer)
  }, [totalMs])

  return (
    <div
      aria-hidden
      inert
      data-pixel-tiles
      className="pointer-events-none absolute inset-0"
      style={{ "--pixel-color": `pixel-color ${fadeMs}ms ease-in-out ${colorDelayMs}ms both` } as React.CSSProperties}
    >
      {delays.map((delay, i) => {
        const top = (Math.floor(i / cols) * 100) / rows
        const left = ((i % cols) * 100) / cols
        return (
          <div
            key={i}
            data-keep-motion
            className="absolute inset-0 grid"
            style={{
              clipPath: `inset(${[top, 100 - left - 100 / cols, 100 - top - 100 / rows, left].map((edge) => `calc(${edge}% - ${OVERLAP_PX}px)`).join(" ")})`,
              animation: `pixel-in ${fadeMs}ms ease-out ${delay}ms both`,
            }}
          >
            {children}
          </div>
        )
      })}
    </div>
  )
}

export { PixelReveal }
