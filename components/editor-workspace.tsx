"use client"

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { toast } from "sonner"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  ArrowLeft01Icon,
  Copy01Icon,
  FileUploadIcon,
  FloppyDiskIcon,
  MagicWand01Icon,
} from "@hugeicons/core-free-icons"

import { AppHeader } from "@/components/app-header"
import { ConfigInspector } from "@/components/config-inspector"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  analyzeConfig,
  detectClientFromContent,
  formatConfigText,
} from "@/lib/parser"
import {
  CLIENT_LABELS,
  type ConfigStats,
  type ProxyCore,
  type SubscriptionDetail,
} from "@/lib/types"

const ConfigEditor = dynamic(
  () => import("@/components/config-editor").then((mod) => mod.ConfigEditor),
  {
    ssr: false,
    loading: () => (
      <Skeleton className="h-[600px] w-full rounded-2xl" />
    ),
  }
)

interface EditorWorkspaceProps {
  initialSub: SubscriptionDetail
}

function isProxyCore(value: string | null): value is ProxyCore {
  return (
    value === "singbox" ||
    value === "mihomo" ||
    value === "v2ray" ||
    value === "custom"
  )
}

export function EditorWorkspace({ initialSub }: EditorWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  )
  const [name, setName] = useState(initialSub.name)
  const [core, setCore] = useState<ProxyCore>(initialSub.core)
  const [enabled, setEnabled] = useState(initialSub.enabled)
  const [token, setToken] = useState(initialSub.token)
  const [description, setDescription] = useState(initialSub.description)
  const [tagsInput, setTagsInput] = useState(initialSub.tags.join(", "))
  const [content, setContent] = useState(initialSub.content)
  const [stats, setStats] = useState<ConfigStats>(initialSub.stats)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  // Debounced real-time config analysis
  useEffect(() => {
    const timer = setTimeout(() => {
      setStats(analyzeConfig(content, core))
    }, 280)
    return () => clearTimeout(timer)
  }, [content, core])

  const handleSave = useCallback(async () => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.error("订阅名称不能为空")
      return
    }

    setSaving(true)
    try {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)

      const res = await fetch(`/api/subscriptions/${initialSub.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          core,
          enabled,
          description,
          tags,
          content,
        }),
      })

      const data = (await res.json()) as SubscriptionDetail & { error?: string }
      if (!res.ok) {
        toast.error(data.error ?? "保存失败")
        return
      }

      setStats(data.stats)
      setDirty(false)
      toast.success("配置已保存至 Cloudflare KV")
    } catch {
      toast.error("网络请求失败")
    } finally {
      setSaving(false)
    }
  }, [initialSub.id, name, core, enabled, description, tagsInput, content])

  // Cmd/Ctrl + S keyboard shortcut
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key?.toLowerCase() === "s") {
        e.preventDefault()
        void handleSave()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [handleSave])

  function handleFormatCode() {
    const formatted = formatConfigText(content, core)
    if (!formatted.ok) {
      toast.error(`格式化失败: ${formatted.error}`)
      return
    }
    setContent(formatted.formatted)
    setDirty(true)
    toast.success(
      core === "v2ray"
        ? "已解码并整理为单行节点列表"
        : `已按 ${CLIENT_LABELS[core]} 标准格式化`
    )
  }

  async function handleImportReplace(file: File) {
    try {
      const text = await file.text()
      const detectedCore = detectClientFromContent(text, file.name)

      setContent(text)
      setCore(detectedCore)
      setDirty(true)
      toast.success(`已载入 ${file.name}（识别为 ${CLIENT_LABELS[detectedCore]}），记得点击保存`)
    } catch {
      toast.error("读取文件失败")
    }
  }

  async function handleCopyUrl() {
    const url = `${origin}/${token}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("订阅链接已复制")
    } catch {
      toast.error("复制失败")
    }
  }

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <AppHeader
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleCopyUrl()}
            >
              <HugeiconsIcon icon={Copy01Icon} size={15} strokeWidth={2} />
              <span className="hidden sm:inline">复制链接</span>
            </Button>
            <Button
              size="sm"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              <HugeiconsIcon icon={FloppyDiskIcon} size={15} strokeWidth={2} />
              {saving ? "保存中..." : dirty ? "保存 *" : "保存"}
            </Button>
          </div>
        }
      />

      {/* Editor Sub-toolbar */}
      <div className="border-b bg-muted/20">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              nativeButton={false}
              render={<Link href="/admin" />}
              title="返回订阅列表"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={2} />
            </Button>

            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setDirty(true)
              }}
              className="h-8 max-w-xs font-medium"
              aria-label="订阅名称"
            />

            {dirty && (
              <Badge variant="outline" className="hidden text-amber-600 sm:inline-flex dark:text-amber-400">
                未保存
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={core}
              onValueChange={(val) => {
                if (isProxyCore(val)) {
                  setCore(val)
                  setDirty(true)
                }
              }}
            >
              <SelectTrigger size="sm" className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="singbox">sing-box</SelectItem>
                <SelectItem value="mihomo">mihomo</SelectItem>
                <SelectItem value="v2ray">v2ray</SelectItem>
                <SelectItem value="custom">通用 / 其他</SelectItem>
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleFormatCode}
            >
              <HugeiconsIcon icon={MagicWand01Icon} size={14} strokeWidth={2} />
              {core === "v2ray" ? "解码 / 整理" : "格式化"}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <HugeiconsIcon icon={FileUploadIcon} size={14} strokeWidth={2} />
              导入覆盖
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.yaml,.yml,.txt,.conf,application/json,text/yaml,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void handleImportReplace(file)
                e.target.value = ""
              }}
            />

            <div className="flex items-center gap-1.5 pl-1 text-xs text-muted-foreground">
              <Switch
                size="sm"
                checked={enabled}
                onCheckedChange={(val) => {
                  setEnabled(val)
                  setDirty(true)
                }}
              />
              <span>{enabled ? "已启用" : "已停用"}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Workspace (Desktop) / Tabs (Mobile) */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-4 sm:px-6">
        <div className="hidden flex-1 gap-4 lg:grid lg:grid-cols-12">
          <div className="col-span-8 flex h-[calc(100svh-10.5rem)] min-h-[520px] flex-col">
            <ConfigEditor
              value={content}
              core={core}
              onChange={(val) => {
                setContent(val)
                setDirty(true)
              }}
            />
          </div>

          <div className="col-span-4 -m-1 h-[calc(100svh-10rem)] min-h-[520px] overflow-y-auto p-1 pr-2 pb-6">
            <ConfigInspector
              subId={initialSub.id}
              name={name}
              core={core}
              token={token}
              origin={origin}
              stats={stats}
              description={description}
              tagsInput={tagsInput}
              onDescriptionChange={(val) => {
                setDescription(val)
                setDirty(true)
              }}
              onTagsInputChange={(val) => {
                setTagsInput(val)
                setDirty(true)
              }}
              onTokenUpdated={setToken}
            />
          </div>
        </div>

        {/* Mobile / Tablet Tabs */}
        <div className="flex flex-1 flex-col lg:hidden">
          <Tabs defaultValue="editor" className="flex flex-1 flex-col">
            <TabsList className="w-full">
              <TabsTrigger value="editor">配置编辑器</TabsTrigger>
              <TabsTrigger value="inspector">
                分析与分发 ({stats.nodeCount} 节点)
              </TabsTrigger>
            </TabsList>

            <TabsContent value="editor" className="mt-3 h-[65svh] min-h-[420px]">
              <ConfigEditor
                value={content}
                core={core}
                onChange={(val) => {
                  setContent(val)
                  setDirty(true)
                }}
              />
            </TabsContent>

            <TabsContent value="inspector" className="mt-3 p-1 pb-6">
              <ConfigInspector
                subId={initialSub.id}
                name={name}
                core={core}
                token={token}
                origin={origin}
                stats={stats}
                description={description}
                tagsInput={tagsInput}
                onDescriptionChange={(val) => {
                  setDescription(val)
                  setDirty(true)
                }}
                onTagsInputChange={(val) => {
                  setTagsInput(val)
                  setDirty(true)
                }}
                onTokenUpdated={setToken}
              />
            </TabsContent>
          </Tabs>
        </div>
      </main>
    </div>
  )
}
