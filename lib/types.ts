export type ProxyCore = "singbox" | "mihomo" | "v2ray" | "custom"

export function isProxyCore(value: unknown): value is ProxyCore {
  return (
    value === "singbox" ||
    value === "mihomo" ||
    value === "v2ray" ||
    value === "custom"
  )
}

export const CLIENT_LABELS: Record<ProxyCore, string> = {
  singbox: "sing-box",
  mihomo: "mihomo",
  v2ray: "v2ray",
  custom: "通用 / 其他",
}

export interface ConfigIssue {
  severity: "error" | "warning"
  message: string
  line?: number
  column?: number
}

export interface ConfigStats {
  valid: boolean
  detectedCore: ProxyCore | "unknown"
  nodeCount: number
  groupCount: number
  ruleCount: number
  ruleSetCount: number
  inboundCount: number
  protocols: Record<string, number>
  issues: ConfigIssue[]
  isBase64Encoded?: boolean
}

export interface SubscriptionMeta {
  id: string
  name: string
  description: string
  core: ProxyCore
  token: string
  enabled: boolean
  tags: string[]
  stats: ConfigStats
  sizeBytes: number
  createdAt: string
  updatedAt: string
}

/**
 * Compact representation stored inside Cloudflare KV `metadata` (<= 1024 bytes).
 */
export interface SubscriptionSummary {
  id: string
  name: string
  core: ProxyCore
  token: string
  enabled: boolean
  tags: string[]
  nodeCount: number
  ruleCount: number
  topProtocols: Array<[string, number]>
  valid: boolean
  warningCount: number
  errorCount: number
  sizeBytes: number
  updatedAt: string
}

export interface SubscriptionDetail extends SubscriptionMeta {
  content: string
}

export type GeoRestrictionMode = "disabled" | "allowlist" | "blocklist"

export function isGeoRestrictionMode(
  value: unknown
): value is GeoRestrictionMode {
  return (
    value === "disabled" || value === "allowlist" || value === "blocklist"
  )
}

export interface SecuritySettings {
  geoMode: GeoRestrictionMode
  geoCountries: string[]
  blockTor: boolean
  allowUnknownCountry: boolean
  blockBots: boolean
  blockEmptyUserAgent: boolean
  customBlockedUAs: string[]
  updatedAt: string
}
