"use client"

import { useState } from "react"
import { toast } from "sonner"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Download01Icon,
  QrCodeIcon,
  RefreshIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"

import { QrDialog } from "@/components/qr-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { validateToken } from "@/lib/token"
import { CLIENT_LABELS, type ConfigStats, type ProxyCore } from "@/lib/types"

interface ConfigInspectorProps {
  subId: string
  name: string
  core: ProxyCore
  token: string
  origin: string
  stats: ConfigStats
  description: string
  tagsInput: string
  onDescriptionChange: (value: string) => void
  onTagsInputChange: (value: string) => void
  onTokenUpdated: (newToken: string) => void
}

export function ConfigInspector({
  subId,
  name,
  core,
  token,
  origin,
  stats,
  description,
  tagsInput,
  onDescriptionChange,
  onTagsInputChange,
  onTokenUpdated,
}: ConfigInspectorProps) {
  const [tokenDraft, setTokenDraft] = useState(token)
  const [updatingToken, setUpdatingToken] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)

  const subUrl = origin ? `${origin}/${token}` : `/${token}`
  const protocolEntries = Object.entries(stats.protocols).sort(
    (a, b) => b[1] - a[1]
  )
  const totalProtocolNodes = Math.max(1, stats.nodeCount)

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(subUrl)
      toast.success("订阅链接已复制")
    } catch {
      toast.error("复制失败")
    }
  }

  async function handleSaveCustomToken() {
    const check = validateToken(tokenDraft)
    if (!check.ok) {
      toast.error(check.error)
      return
    }
    if (check.token === token) return

    setUpdatingToken(true)
    try {
      const res = await fetch(`/api/subscriptions/${subId}/token`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: check.token }),
      })
      const data = (await res.json()) as { token?: string; error?: string }
      if (!res.ok || !data.token) {
        toast.error(data.error ?? "更新 Token 失败")
        return
      }
      onTokenUpdated(data.token)
      toast.success(`订阅路径已更新为 /${data.token}`)
    } catch {
      toast.error("网络请求失败")
    } finally {
      setUpdatingToken(false)
    }
  }

  async function handleRandomToken() {
    setUpdatingToken(true)
    try {
      const res = await fetch(`/api/subscriptions/${subId}/token`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
      const data = (await res.json()) as { token?: string; error?: string }
      if (!res.ok || !data.token) {
        toast.error(data.error ?? "重置 Token 失败")
        return
      }
      setTokenDraft(data.token)
      onTokenUpdated(data.token)
      toast.success("已生成新的随机订阅 Token")
    } catch {
      toast.error("网络请求失败")
    } finally {
      setUpdatingToken(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Subscription Distribution Card */}
      <Card size="sm" className="gap-3">
        <CardHeader>
          <CardTitle className="text-sm font-medium">订阅分发</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-xl border border-border/80 bg-input/30 px-3 py-2 font-mono text-xs leading-relaxed break-all text-foreground/90 select-all">
            {subUrl}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="xs" className="flex-1" onClick={copyUrl}>
              <HugeiconsIcon icon={Copy01Icon} size={14} strokeWidth={2} />
              复制链接
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => setQrOpen(true)}
            >
              <HugeiconsIcon icon={QrCodeIcon} size={14} strokeWidth={2} />
              二维码
            </Button>
            <Button
              size="xs"
              variant="outline"
              nativeButton={false}
              render={<a href={`/${token}?download=1`} download />}
            >
              <HugeiconsIcon icon={Download01Icon} size={14} strokeWidth={2} />
              下载
            </Button>
          </div>

          <Separator className="bg-border/60" />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="custom-token-input"
                className="text-xs text-muted-foreground"
              >
                自定义 Token
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="text-muted-foreground hover:text-foreground"
                disabled={updatingToken}
                onClick={() => void handleRandomToken()}
              >
                <HugeiconsIcon icon={RefreshIcon} size={13} strokeWidth={2} />
                随机重置
              </Button>
            </div>
            <div className="flex gap-1.5">
              <Input
                id="custom-token-input"
                value={tokenDraft}
                onChange={(e) => setTokenDraft(e.target.value)}
                placeholder="例如：singbox.json"
                className="h-8 font-mono text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={updatingToken || tokenDraft.trim() === token}
                onClick={() => void handleSaveCustomToken()}
              >
                <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2} />
                应用
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Live Config Analysis Card */}
      <Card size="sm" className="gap-3">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium">配置分析</CardTitle>
            {stats.valid ? (
              <Badge variant="secondary" className="gap-1 text-foreground">
                <HugeiconsIcon
                  icon={CheckmarkCircle02Icon}
                  size={12}
                  strokeWidth={2}
                />
                校验通过
              </Badge>
            ) : (
              <Badge variant="destructive">格式错误</Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3.5">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2 text-xs ring-1 ring-inset ring-foreground/5">
            <span className="shrink-0 text-muted-foreground">识别格式</span>
            <span className="truncate font-medium text-foreground">
              {stats.detectedCore === "unknown"
                ? `未识别 (按 ${CLIENT_LABELS[core]} 解析)`
                : CLIENT_LABELS[stats.detectedCore]}
              {core === "v2ray" && stats.isBase64Encoded ? " · Base64" : ""}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-muted/40 px-3 py-2.5 ring-1 ring-inset ring-foreground/5">
              <div className="text-[11px] text-muted-foreground">代理节点</div>
              <div className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums">
                {stats.nodeCount}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 px-3 py-2.5 ring-1 ring-inset ring-foreground/5">
              <div className="text-[11px] text-muted-foreground">代理分组</div>
              <div className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums">
                {stats.groupCount}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 px-3 py-2.5 ring-1 ring-inset ring-foreground/5">
              <div className="text-[11px] text-muted-foreground">
                {core === "custom" ? "有效行" : "路由规则"}
              </div>
              <div className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums">
                {stats.ruleCount}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 px-3 py-2.5 ring-1 ring-inset ring-foreground/5">
              <div className="text-[11px] text-muted-foreground">
                {core === "singbox" ? "规则集" : "Providers"}
              </div>
              <div className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums">
                {stats.ruleSetCount}
              </div>
            </div>
          </div>

          {protocolEntries.length > 0 && (
            <div className="space-y-2 pt-0.5">
              <div className="text-xs font-medium text-muted-foreground">
                协议分布
              </div>
              <div className="space-y-2">
                {protocolEntries.map(([proto, count]) => {
                  const pct = Math.round((count / totalProtocolNodes) * 100)
                  return (
                    <div key={proto} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-foreground">{proto}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary/85 transition-all duration-300"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {stats.issues.length > 0 && (
            <div className="space-y-2 pt-0.5">
              <div className="text-xs font-medium text-muted-foreground">
                校验诊断 ({stats.issues.length})
              </div>
              <div className="scrollbar-subtle max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {stats.issues.map((issue, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                      issue.severity === "error"
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : "border-border bg-muted/40 text-foreground"
                    }`}
                  >
                    <HugeiconsIcon
                      icon={Alert02Icon}
                      size={14}
                      strokeWidth={2}
                      className={`mt-0.5 shrink-0 ${
                        issue.severity === "error"
                          ? "text-destructive"
                          : "text-muted-foreground"
                      }`}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="leading-snug break-words">
                        {issue.message}
                      </div>
                      {issue.line !== undefined && (
                        <div
                          className={`font-mono text-[10px] ${
                            issue.severity === "error"
                              ? "opacity-80"
                              : "text-muted-foreground"
                          }`}
                        >
                          第 {issue.line} 行
                          {issue.column !== undefined
                            ? ` · 第 ${issue.column} 列`
                            : ""}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Metadata Card */}
      <Card size="sm" className="gap-3">
        <CardHeader>
          <CardTitle className="text-sm font-medium">元信息</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="meta-tags" className="text-xs text-muted-foreground">
              标签
            </Label>
            <Input
              id="meta-tags"
              value={tagsInput}
              onChange={(e) => onTagsInputChange(e.target.value)}
              placeholder="逗号分隔"
              className="h-8 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="meta-desc" className="text-xs text-muted-foreground">
              备注
            </Label>
            <Textarea
              id="meta-desc"
              rows={3}
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              className="min-h-20 py-2 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      <QrDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        name={name}
        url={subUrl}
      />
    </div>
  )
}
