"use client"

import { useState, useRef } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  FileUploadIcon,
  RefreshIcon,
  Add01Icon,
} from "@hugeicons/core-free-icons"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { detectClientFromContent } from "@/lib/parser"
import { generateRandomToken, validateToken } from "@/lib/token"
import { CLIENT_LABELS, type ProxyCore } from "@/lib/types"

interface CreateSubDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  origin: string
  onCreated?: () => void
}

const CORE_SELECT_ITEMS: Record<ProxyCore, string> = {
  singbox: "sing-box",
  mihomo: "mihomo",
  v2ray: "v2ray (URI / Base64)",
  custom: "通用 / 其他",
}

function isProxyCore(value: string | null): value is ProxyCore {
  return (
    value === "singbox" ||
    value === "mihomo" ||
    value === "v2ray" ||
    value === "custom"
  )
}

export function CreateSubDialog({
  open,
  onOpenChange,
  origin,
  onCreated,
}: CreateSubDialogProps) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState("")
  const [core, setCore] = useState<ProxyCore>("singbox")
  const [token, setToken] = useState("")
  const [description, setDescription] = useState("")
  const [tagsInput, setTagsInput] = useState("")
  const [content, setContent] = useState("")
  const [uploadedFilename, setUploadedFilename] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [dragging, setDragging] = useState(false)

  function resetForm() {
    setName("")
    setCore("singbox")
    setToken("")
    setDescription("")
    setTagsInput("")
    setContent("")
    setUploadedFilename(null)
    setSubmitting(false)
  }

  async function handleFile(file: File) {
    try {
      const text = await file.text()
      const detectedCore = detectClientFromContent(text, file.name)

      setContent(text)
      setCore(detectedCore)

      const baseName = file.name.replace(/\.(json|ya?ml|txt|conf)$/i, "")
      if (!name.trim()) {
        setName(baseName)
      }
      setUploadedFilename(file.name)
      toast.success(`已读取 ${file.name}（自动识别为 ${CLIENT_LABELS[detectedCore]}）`)
    } catch {
      toast.error("读取文件失败")
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.error("请输入订阅名称")
      return
    }

    const trimmedToken = token.trim()
    if (trimmedToken) {
      const check = validateToken(trimmedToken)
      if (!check.ok) {
        toast.error(check.error)
        return
      }
    }

    setSubmitting(true)
    try {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)

      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          core,
          token: trimmedToken || undefined,
          description: description.trim(),
          tags,
          content: content || undefined,
        }),
      })

      const data = (await res.json()) as { id?: string; error?: string }
      if (!res.ok) {
        toast.error(data.error ?? "创建订阅失败")
        setSubmitting(false)
        return
      }

      toast.success("订阅已创建")
      onOpenChange(false)
      resetForm()
      onCreated?.()
      if (data.id) {
        router.push(`/admin/subs/${data.id}`)
      }
    } catch {
      toast.error("网络请求失败")
      setSubmitting(false)
    }
  }

  const previewToken = token.trim() || "<自动生成随机 Token>"

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resetForm()
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="sm:max-w-lg dark:ring-foreground/10">
        <DialogHeader>
          <DialogTitle>新建或导入订阅</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                fileInputRef.current?.click()
              }
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              const file = e.dataTransfer.files?.[0]
              if (file) void handleFile(file)
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed px-4 py-5 text-center transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
              dragging
                ? "border-foreground/50 bg-accent/60"
                : "border-border bg-input/20 hover:border-foreground/30 hover:bg-input/40"
            }`}
          >
            <HugeiconsIcon
              icon={FileUploadIcon}
              size={22}
              strokeWidth={1.8}
              className="text-muted-foreground"
            />
            <div className="text-xs font-medium">
              {uploadedFilename ? (
                <span className="text-foreground">已载入: {uploadedFilename}</span>
              ) : (
                "点击或拖拽导入配置文件"
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.yaml,.yml,.txt,.conf,application/json,text/yaml,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void handleFile(file)
                e.target.value = ""
              }}
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sub-name">订阅名称</Label>
              <Input
                id="sub-name"
                placeholder="例如：主力节点订阅"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>适用客户端</Label>
              <Select
                items={CORE_SELECT_ITEMS}
                value={core}
                onValueChange={(val) => {
                  if (isProxyCore(val)) setCore(val)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="singbox">sing-box</SelectItem>
                  <SelectItem value="mihomo">mihomo</SelectItem>
                  <SelectItem value="v2ray">v2ray (URI / Base64)</SelectItem>
                  <SelectItem value="custom">通用 / 其他</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="sub-token">自定义 Token</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setToken(generateRandomToken(12))}
                >
                  <HugeiconsIcon
                    icon={RefreshIcon}
                    size={13}
                    strokeWidth={2}
                    data-icon="inline-start"
                  />
                  随机生成
                </Button>
              </div>
              <Input
                id="sub-token"
                placeholder="留空自动生成"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <p className="px-1 text-[11px] break-all text-muted-foreground">
                {origin ? `${origin}/` : "/"}
                <span className="font-medium text-foreground">{previewToken}</span>
              </p>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sub-tags">标签</Label>
              <Input
                id="sub-tags"
                placeholder="逗号分隔（可选）"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sub-desc">备注</Label>
              <Textarea
                id="sub-desc"
                rows={2}
                placeholder="可选"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              取消
            </Button>
            <Button type="submit" disabled={submitting}>
              <HugeiconsIcon
                icon={Add01Icon}
                size={16}
                strokeWidth={2}
                data-icon="inline-start"
              />
              {submitting ? "创建中..." : "创建并进入编辑"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
