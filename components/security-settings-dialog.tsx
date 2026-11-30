"use client"

import { useState } from "react"
import { toast } from "sonner"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  FloppyDiskIcon,
  Globe02Icon,
  Shield01Icon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@/components/ui/badge"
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
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { COMMON_REGIONS, normalizeCountryCodes } from "@/lib/security"
import type { GeoRestrictionMode, SecuritySettings } from "@/lib/types"

interface SecuritySettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialSettings: SecuritySettings
  detectedCountry: string | null
  onSaved: (settings: SecuritySettings) => void
}

function isGeoMode(val: string | null): val is GeoRestrictionMode {
  return val === "disabled" || val === "allowlist" || val === "blocklist"
}

export function SecuritySettingsDialog({
  open,
  onOpenChange,
  initialSettings,
  detectedCountry,
  onSaved,
}: SecuritySettingsDialogProps) {
  const [geoMode, setGeoMode] = useState<GeoRestrictionMode>(
    initialSettings.geoMode
  )
  const [geoCountries, setGeoCountries] = useState<string[]>(
    initialSettings.geoCountries
  )
  const [customCountryInput, setCustomCountryInput] = useState("")
  const [blockTor, setBlockTor] = useState(initialSettings.blockTor)
  const [allowUnknownCountry, setAllowUnknownCountry] = useState(
    initialSettings.allowUnknownCountry
  )
  const [blockBots, setBlockBots] = useState(initialSettings.blockBots)
  const [blockEmptyUserAgent, setBlockEmptyUserAgent] = useState(
    initialSettings.blockEmptyUserAgent
  )
  const [customBlockedText, setCustomBlockedText] = useState(
    initialSettings.customBlockedUAs.join("\n")
  )
  const [saving, setSaving] = useState(false)

  function syncFromProps(settings: SecuritySettings) {
    setGeoMode(settings.geoMode)
    setGeoCountries(settings.geoCountries)
    setBlockTor(settings.blockTor)
    setAllowUnknownCountry(settings.allowUnknownCountry)
    setBlockBots(settings.blockBots)
    setBlockEmptyUserAgent(settings.blockEmptyUserAgent)
    setCustomBlockedText(settings.customBlockedUAs.join("\n"))
    setCustomCountryInput("")
  }

  function toggleCountry(code: string) {
    setGeoCountries((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    )
  }

  function addCustomCountries() {
    const parsed = normalizeCountryCodes(customCountryInput.split(/[\s,;]+/))
    if (parsed.length === 0) {
      toast.error("请输入有效的两位 ISO 国家/地区代码（例如 NL、RU）")
      return
    }
    setGeoCountries((prev) => normalizeCountryCodes([...prev, ...parsed]))
    setCustomCountryInput("")
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()

    const pendingCustom = customCountryInput.trim()
      ? normalizeCountryCodes(customCountryInput.split(/[\s,;]+/))
      : []
    const finalCountries = normalizeCountryCodes([
      ...geoCountries,
      ...pendingCustom,
    ])

    if (geoMode !== "disabled" && finalCountries.length === 0) {
      toast.error("启用地区限制时，请至少选择一个国家或地区代码")
      return
    }

    const customBlockedUAs = customBlockedText
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    setSaving(true)
    try {
      const res = await fetch("/api/settings/security", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          geoMode,
          geoCountries: finalCountries,
          blockTor,
          allowUnknownCountry,
          blockBots,
          blockEmptyUserAgent,
          customBlockedUAs,
        }),
      })

      const data = (await res.json()) as {
        settings?: SecuritySettings
        error?: string
      }

      if (!res.ok || !data.settings) {
        toast.error(data.error ?? "保存安全设置失败")
        return
      }

      onSaved(data.settings)
      toast.success("安全与访问策略已保存")
      onOpenChange(false)
    } catch {
      toast.error("网络请求失败")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          syncFromProps(initialSettings)
        }
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <HugeiconsIcon icon={Shield01Icon} size={18} strokeWidth={2} />
            访问控制
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-5">
          {/* Geo Restriction Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <HugeiconsIcon icon={Globe02Icon} size={15} strokeWidth={2} />
                国家 / 地区限制
              </div>
              {detectedCountry && (
                <Badge variant="outline" className="text-[11px]">
                  当前: {detectedCountry}
                </Badge>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">限制模式</Label>
              <Select
                value={geoMode}
                onValueChange={(val) => {
                  if (isGeoMode(val)) setGeoMode(val)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="disabled">不限制地区（全部放行）</SelectItem>
                  <SelectItem value="allowlist">
                    白名单模式（仅允许指定国家/地区访问）
                  </SelectItem>
                  <SelectItem value="blocklist">
                    黑名单模式（禁止指定国家/地区访问）
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {geoMode !== "disabled" && (
              <div className="space-y-2.5 rounded-2xl border bg-muted/25 p-3">
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_REGIONS.map((region) => {
                    const selected = geoCountries.includes(region.code)
                    return (
                      <button
                        key={region.code}
                        type="button"
                        onClick={() => toggleCountry(region.code)}
                        className={`rounded-lg border px-2 py-1 text-xs transition-colors ${
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-background hover:bg-muted"
                        }`}
                      >
                        {region.code} · {region.label}
                      </button>
                    )
                  })}
                </div>

                {geoCountries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] text-muted-foreground">
                      已选 ({geoCountries.length}):
                    </span>
                    {geoCountries.map((code) => (
                      <Badge
                        key={code}
                        variant="secondary"
                        className="cursor-pointer gap-1"
                        onClick={() => toggleCountry(code)}
                      >
                        {code} ×
                      </Badge>
                    ))}
                  </div>
                )}

                <div className="flex gap-1.5 pt-1">
                  <Input
                    value={customCountryInput}
                    onChange={(e) => setCustomCountryInput(e.target.value)}
                    placeholder="添加其他两位代码，如 NL, RU, ID"
                    className="h-8 text-xs uppercase"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addCustomCountries()
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={addCustomCountries}
                  >
                    添加
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-medium">拦截 Tor (T1)</span>
                <Switch checked={blockTor} onCheckedChange={setBlockTor} />
              </div>

              {geoMode !== "disabled" && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs font-medium">放行未知地区</span>
                  <Switch
                    checked={allowUnknownCountry}
                    onCheckedChange={setAllowUnknownCountry}
                  />
                </div>
              )}
            </div>
          </section>

          <Separator />

          {/* Bot & Search Engine Blocking Section */}
          <section className="space-y-3">
            <div className="text-xs font-semibold">爬虫与机器人屏蔽</div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-medium">拦截搜索引擎与机器人</span>
              <Switch checked={blockBots} onCheckedChange={setBlockBots} />
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-medium">拦截空 User-Agent</span>
              <Switch
                checked={blockEmptyUserAgent}
                onCheckedChange={setBlockEmptyUserAgent}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="custom-ua-block" className="text-xs">
                自定义屏蔽 UA
              </Label>
              <Textarea
                id="custom-ua-block"
                rows={2}
                value={customBlockedText}
                onChange={(e) => setCustomBlockedText(e.target.value)}
                placeholder="每行或逗号分隔，如 curl, python-requests"
                className="font-mono text-xs"
              />
            </div>
          </section>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              <HugeiconsIcon icon={FloppyDiskIcon} size={15} strokeWidth={2} />
              {saving ? "保存中..." : "保存策略"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
