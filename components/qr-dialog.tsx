"use client"

import { useMemo } from "react"
import { renderSVG } from "uqr"
import { toast } from "sonner"
import { HugeiconsIcon } from "@hugeicons/react"
import { Copy01Icon, Download01Icon } from "@hugeicons/core-free-icons"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface QrDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  url: string
}

export function QrDialog({ open, onOpenChange, name, url }: QrDialogProps) {
  const svgMarkup = useMemo(() => {
    if (!url) return ""
    return renderSVG(url, {
      border: 2,
      ecc: "M",
    })
  }, [url])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url)
      toast.success("订阅链接已复制")
    } catch {
      toast.error("复制失败，请手动复制")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="truncate">{name}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4">
          <div
            className="w-52 rounded-2xl border bg-white p-3 shadow-xs [&_svg]:h-auto [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />

          <div className="w-full rounded-xl border bg-muted/40 px-3 py-2 text-xs break-all text-muted-foreground">
            {url}
          </div>

          <div className="flex w-full gap-2">
            <Button className="flex-1" onClick={handleCopy}>
              <HugeiconsIcon icon={Copy01Icon} size={16} strokeWidth={2} />
              复制链接
            </Button>
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href={`${url}?download=1`} download />}
            >
              <HugeiconsIcon icon={Download01Icon} size={16} strokeWidth={2} />
              下载
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
