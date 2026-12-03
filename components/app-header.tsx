"use client"

import Link from "next/link"
import { HugeiconsIcon } from "@hugeicons/react"
import { Layers01Icon } from "@hugeicons/core-free-icons"

interface AppHeaderProps {
  actions?: React.ReactNode
}

export function AppHeader({ actions }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 rounded-4xl py-1 pr-2 font-heading text-sm font-semibold tracking-tight transition-opacity outline-none hover:opacity-75 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <HugeiconsIcon icon={Layers01Icon} size={16} strokeWidth={2} />
          <span>Sub Manager</span>
        </Link>

        {actions && (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
    </header>
  )
}
