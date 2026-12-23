import * as React from "react"

import { cn } from "@/lib/utils"

/** The shared hover: a brighter card, a soft blue edge and a faint glow, plus a small lift unless reduced motion is on. The strip below keeps the pointer on a lifted card. */
const CARD_HOVER = [
  "relative transition-[translate,border-color,box-shadow,--tw-gradient-from,--tw-gradient-to] duration-200 ease-out",
  "after:absolute after:inset-x-0 after:top-full after:h-1",
  "hover:from-[#1f2850] hover:to-[#121936] has-focus-visible:from-[#1f2850] has-focus-visible:to-[#121936]",
  "hover:border-brand-soft/60 hover:shadow-[0_6px_28px_rgb(72_123_255/0.25)] motion-safe:hover:-translate-y-0.5",
  "has-focus-visible:border-brand-soft/60 has-focus-visible:shadow-[0_6px_28px_rgb(72_123_255/0.25)] motion-safe:has-focus-visible:-translate-y-0.5",
]

/** Put on a card's main button to stretch it over the whole card, so clicking anywhere on the card works. */
const COVER_CARD = "after:absolute after:inset-0 after:rounded-[inherit]"

function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn(
        "flex flex-col gap-4 rounded-2xl border bg-linear-to-br from-secondary to-card py-5 text-card-foreground",
        CARD_HOVER,
        className
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-x-3 gap-y-1 px-5 has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-6",
        className
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn("font-medium", className)}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-5", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex items-center px-5 [.border-t]:pt-6", className)}
      {...props}
    />
  )
}

export {
  COVER_CARD,
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
