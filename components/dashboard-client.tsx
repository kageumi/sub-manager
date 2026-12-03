"use client"

import { useMemo, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Add01Icon,
  Alert02Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Delete02Icon,
  Download01Icon,
  Edit02Icon,
  MoreVerticalIcon,
  QrCodeIcon,
  Search01Icon,
  Shield01Icon,
} from "@hugeicons/core-free-icons"

import { AppHeader } from "@/components/app-header"
import { CreateSubDialog } from "@/components/create-sub-dialog"
import { QrDialog } from "@/components/qr-dialog"
import { SecuritySettingsDialog } from "@/components/security-settings-dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  CLIENT_LABELS,
  type SecuritySettings,
  type SubscriptionSummary,
} from "@/lib/types"

interface DashboardClientProps {
  initialItems: SubscriptionSummary[]
  initialSecurity: SecuritySettings
  detectedCountry: string | null
  loadError?: string | null
}

const CORE_FILTER_ITEMS: Record<string, string> = {
  all: "全部客户端",
  singbox: "sing-box",
  mihomo: "mihomo",
  v2ray: "v2ray",
  custom: "通用 / 其他",
}

const STATUS_FILTER_ITEMS: Record<string, string> = {
  all: "全部状态",
  enabled: "已启用",
  disabled: "已停用",
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function DashboardClient({
  initialItems,
  initialSecurity,
  detectedCountry,
  loadError,
}: DashboardClientProps) {
  const [items, setItems] = useState<SubscriptionSummary[]>(initialItems)
  const [security, setSecurity] = useState<SecuritySettings>(initialSecurity)
  const [securityOpen, setSecurityOpen] = useState(false)
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  )
  const [search, setSearch] = useState("")
  const [coreFilter, setCoreFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [createOpen, setCreateOpen] = useState(false)
  const [qrTarget, setQrTarget] = useState<{ name: string; url: string } | null>(
    null
  )
  const [deleteTarget, setDeleteTarget] = useState<SubscriptionSummary | null>(
    null
  )
  const [deleting, setDeleting] = useState(false)

  async function refreshList() {
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" })
      if (!res.ok) return
      const data = (await res.json()) as { items?: SubscriptionSummary[] }
      if (Array.isArray(data.items)) {
        setItems(data.items)
      }
    } catch {
      // Ignore silent refresh error
    }
  }

  async function handleToggleEnabled(item: SubscriptionSummary, next: boolean) {
    setItems((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, enabled: next } : row))
    )

    try {
      const res = await fetch(`/api/subscriptions/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      })
      if (!res.ok) {
        throw new Error("更新失败")
      }
      toast.success(next ? `已启用 ${item.name}` : `已停用 ${item.name}`)
    } catch {
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, enabled: !next } : row
        )
      )
      toast.error("状态更新失败")
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/subscriptions/${deleteTarget.id}`, {
        method: "DELETE",
      })
      if (!res.ok) {
        toast.error("删除失败")
        setDeleting(false)
        return
      }
      setItems((prev) => prev.filter((row) => row.id !== deleteTarget.id))
      toast.success(`已删除 "${deleteTarget.name}"`)
      setDeleteTarget(null)
    } catch {
      toast.error("网络请求失败")
    } finally {
      setDeleting(false)
    }
  }

  async function copySubUrl(token: string) {
    const fullUrl = `${origin}/${token}`
    try {
      await navigator.clipboard.writeText(fullUrl)
      toast.success("订阅链接已复制")
    } catch {
      toast.error("复制失败")
    }
  }

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((item) => {
      if (coreFilter !== "all" && item.core !== coreFilter) return false
      if (statusFilter === "enabled" && !item.enabled) return false
      if (statusFilter === "disabled" && item.enabled) return false
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        item.token.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [items, search, coreFilter, statusFilter])

  const stats = useMemo(() => {
    return {
      total: items.length,
      singbox: items.filter((i) => i.core === "singbox").length,
      mihomo: items.filter((i) => i.core === "mihomo").length,
      v2ray: items.filter((i) => i.core === "v2ray").length,
      enabled: items.filter((i) => i.enabled).length,
    }
  }, [items])

  const hasActiveFilter =
    search.trim().length > 0 || coreFilter !== "all" || statusFilter !== "all"

  return (
    <div className="min-h-svh bg-background">
      <AppHeader
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSecurityOpen(true)}
            >
              <HugeiconsIcon
                icon={Shield01Icon}
                size={15}
                strokeWidth={2}
                data-icon="inline-start"
              />
              <span className="hidden sm:inline">访问控制</span>
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <HugeiconsIcon
                icon={Add01Icon}
                size={16}
                strokeWidth={2}
                data-icon="inline-start"
              />
              新建 / 导入
            </Button>
          </div>
        }
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {loadError && (
          <div className="flex items-start gap-3 rounded-2xl bg-destructive/10 px-4 py-3 text-xs text-destructive ring-1 ring-destructive/20 dark:bg-destructive/15 dark:ring-destructive/30">
            <HugeiconsIcon
              icon={Alert02Icon}
              size={18}
              strokeWidth={2}
              className="mt-0.5 shrink-0"
            />
            <div>
              <div className="font-semibold">KV 读取异常</div>
              <div className="mt-0.5 opacity-90">{loadError}</div>
            </div>
          </div>
        )}

        {/* Stats */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card size="sm">
            <CardHeader className="gap-1.5">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>全部订阅</span>
                <span className="tabular-nums">{stats.enabled} 启用</span>
              </div>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {stats.total}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="gap-1.5">
              <div className="text-xs text-muted-foreground">sing-box</div>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {stats.singbox}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="gap-1.5">
              <div className="text-xs text-muted-foreground">mihomo</div>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {stats.mihomo}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="gap-1.5">
              <div className="text-xs text-muted-foreground">v2ray</div>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {stats.v2ray}
              </CardTitle>
            </CardHeader>
          </Card>
        </section>

        {/* Filters */}
        <section className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <HugeiconsIcon
              icon={Search01Icon}
              size={16}
              strokeWidth={2}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              placeholder="搜索订阅名称、自定义 Token 或标签..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex items-center gap-2">
            <Select
              items={CORE_FILTER_ITEMS}
              value={coreFilter}
              onValueChange={(val) => setCoreFilter(val ?? "all")}
            >
              <SelectTrigger className="flex-1 sm:w-36 sm:flex-none">
                <SelectValue placeholder="客户端" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部客户端</SelectItem>
                <SelectItem value="singbox">sing-box</SelectItem>
                <SelectItem value="mihomo">mihomo</SelectItem>
                <SelectItem value="v2ray">v2ray</SelectItem>
                <SelectItem value="custom">通用 / 其他</SelectItem>
              </SelectContent>
            </Select>

            <Select
              items={STATUS_FILTER_ITEMS}
              value={statusFilter}
              onValueChange={(val) => setStatusFilter(val ?? "all")}
            >
              <SelectTrigger className="flex-1 sm:w-28 sm:flex-none">
                <SelectValue placeholder="状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                <SelectItem value="enabled">已启用</SelectItem>
                <SelectItem value="disabled">已停用</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </section>

        {/* Subscription Cards */}
        {filteredItems.length === 0 ? (
          <Card className="py-12 text-center">
            <CardContent className="flex flex-col items-center gap-3">
              <div className="text-sm font-medium text-muted-foreground">
                {items.length === 0 ? "暂无订阅" : "无匹配订阅"}
              </div>
              {items.length === 0 ? (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <HugeiconsIcon
                    icon={Add01Icon}
                    size={16}
                    strokeWidth={2}
                    data-icon="inline-start"
                  />
                  新建订阅
                </Button>
              ) : (
                hasActiveFilter && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearch("")
                      setCoreFilter("all")
                      setStatusFilter("all")
                    }}
                  >
                    重置筛选
                  </Button>
                )
              )}
            </CardContent>
          </Card>
        ) : (
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredItems.map((item) => {
              const subUrl = `${origin}/${item.token}`
              const clientLabel = CLIENT_LABELS[item.core] ?? item.core

              return (
                <Card
                  key={item.id}
                  className={`flex flex-col justify-between transition-colors hover:ring-foreground/20 ${
                    item.enabled ? "" : "opacity-75"
                  }`}
                >
                  <CardHeader className="gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              item.core === "singbox"
                                ? "default"
                                : item.core === "custom"
                                  ? "outline"
                                  : "secondary"
                            }
                          >
                            {clientLabel}
                          </Badge>
                          {item.valid ? (
                            item.warningCount > 0 ? (
                              <Badge variant="outline">
                                {item.warningCount} 告警
                              </Badge>
                            ) : (
                              <Badge variant="secondary">
                                <HugeiconsIcon
                                  icon={CheckmarkCircle02Icon}
                                  size={12}
                                  strokeWidth={2}
                                  data-icon="inline-start"
                                />
                                校验通过
                              </Badge>
                            )
                          ) : (
                            <Badge variant="destructive">
                              {item.errorCount || 1} 错误
                            </Badge>
                          )}
                        </div>

                        <CardTitle className="truncate text-base">
                          <Link
                            href={`/admin/subs/${item.id}`}
                            className="underline-offset-4 hover:underline"
                          >
                            {item.name}
                          </Link>
                        </CardTitle>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Switch
                          checked={item.enabled}
                          onCheckedChange={(checked) =>
                            void handleToggleEnabled(item, checked)
                          }
                          aria-label={item.enabled ? "停用订阅" : "启用订阅"}
                        />

                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={<Button variant="ghost" size="icon-xs" />}
                          >
                            <HugeiconsIcon
                              icon={MoreVerticalIcon}
                              size={16}
                              strokeWidth={2}
                            />
                            <span className="sr-only">更多操作</span>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              render={<Link href={`/admin/subs/${item.id}`} />}
                            >
                              <HugeiconsIcon icon={Edit02Icon} size={15} strokeWidth={2} />
                              打开编辑器
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void copySubUrl(item.token)}
                            >
                              <HugeiconsIcon icon={Copy01Icon} size={15} strokeWidth={2} />
                              复制订阅链接
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                setQrTarget({ name: item.name, url: subUrl })
                              }
                            >
                              <HugeiconsIcon icon={QrCodeIcon} size={15} strokeWidth={2} />
                              显示二维码
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              render={
                                <a href={`/${item.token}?download=1`} download />
                              }
                            >
                              <HugeiconsIcon icon={Download01Icon} size={15} strokeWidth={2} />
                              下载订阅文件
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <HugeiconsIcon icon={Delete02Icon} size={15} strokeWidth={2} />
                              删除订阅
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    {/* Root Token URL Preview */}
                    <div className="flex items-center justify-between gap-2 rounded-4xl border border-border/80 bg-input/30 py-1 pr-1.5 pl-3 text-xs">
                      <span className="truncate font-mono text-muted-foreground">
                        /{item.token}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          title="复制链接"
                          aria-label="复制订阅链接"
                          onClick={() => void copySubUrl(item.token)}
                        >
                          <HugeiconsIcon icon={Copy01Icon} size={14} strokeWidth={2} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          title="二维码"
                          aria-label="显示二维码"
                          onClick={() =>
                            setQrTarget({ name: item.name, url: subUrl })
                          }
                        >
                          <HugeiconsIcon icon={QrCodeIcon} size={14} strokeWidth={2} />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-muted/40 px-2.5 py-2 ring-1 ring-foreground/5 dark:bg-muted/30">
                        <div className="text-[11px] text-muted-foreground">节点</div>
                        <div className="text-sm font-semibold tabular-nums">
                          {item.nodeCount}
                        </div>
                      </div>
                      <div className="rounded-xl bg-muted/40 px-2.5 py-2 ring-1 ring-foreground/5 dark:bg-muted/30">
                        <div className="text-[11px] text-muted-foreground">
                          {item.core === "custom" ? "有效行" : "规则"}
                        </div>
                        <div className="text-sm font-semibold tabular-nums">
                          {item.ruleCount}
                        </div>
                      </div>
                      <div className="rounded-xl bg-muted/40 px-2.5 py-2 ring-1 ring-foreground/5 dark:bg-muted/30">
                        <div className="text-[11px] text-muted-foreground">大小</div>
                        <div className="text-sm font-semibold tabular-nums">
                          {formatBytes(item.sizeBytes)}
                        </div>
                      </div>
                    </div>

                    {item.topProtocols.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {item.topProtocols.map(([proto, count]) => (
                          <Badge
                            key={proto}
                            variant="secondary"
                            className="text-[11px] font-normal tabular-nums"
                          >
                            {proto} · {count}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {item.tags.map((tag) => (
                          <Badge
                            key={tag}
                            variant="outline"
                            className="text-[11px] font-normal text-muted-foreground"
                          >
                            #{tag}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardContent>

                  <CardFooter className="justify-between border-t border-border/60 pt-4 text-[11px] text-muted-foreground">
                    <span className="tabular-nums">更新于 {formatDate(item.updatedAt)}</span>
                    <Button
                      size="xs"
                      variant="outline"
                      nativeButton={false}
                      render={<Link href={`/admin/subs/${item.id}`} />}
                    >
                      <HugeiconsIcon
                        icon={Edit02Icon}
                        size={13}
                        strokeWidth={2}
                        data-icon="inline-start"
                      />
                      编辑配置
                    </Button>
                  </CardFooter>
                </Card>
              )
            })}
          </section>
        )}
      </main>

      <CreateSubDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        origin={origin}
        onCreated={() => void refreshList()}
      />

      <SecuritySettingsDialog
        open={securityOpen}
        onOpenChange={setSecurityOpen}
        initialSettings={security}
        detectedCountry={detectedCountry}
        onSaved={setSecurity}
      />

      <QrDialog
        open={qrTarget !== null}
        onOpenChange={(open) => {
          if (!open) setQrTarget(null)
        }}
        name={qrTarget?.name ?? ""}
        url={qrTarget?.url ?? ""}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent className="dark:ring-foreground/10">
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除订阅？</AlertDialogTitle>
            <AlertDialogDescription>
              将永久删除订阅「{deleteTarget?.name}」及其根目录链接{" "}
              <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                /{deleteTarget?.token}
              </code>
              ，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleDeleteConfirm()}
            >
              {deleting ? "删除中..." : "确认删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
