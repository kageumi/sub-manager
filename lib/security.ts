import type { SecuritySettings } from "@/lib/types"

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  geoMode: "disabled",
  geoCountries: [],
  blockTor: true,
  allowUnknownCountry: true,
  blockBots: true,
  blockEmptyUserAgent: false,
  customBlockedUAs: [],
  updatedAt: "",
}

export const COMMON_REGIONS: Array<{ code: string; label: string }> = [
  { code: "CN", label: "中国大陆" },
  { code: "HK", label: "中国香港" },
  { code: "TW", label: "中国台湾" },
  { code: "MO", label: "中国澳门" },
  { code: "JP", label: "日本" },
  { code: "SG", label: "新加坡" },
  { code: "US", label: "美国" },
  { code: "KR", label: "韩国" },
  { code: "GB", label: "英国" },
  { code: "DE", label: "德国" },
  { code: "FR", label: "法国" },
  { code: "CA", label: "加拿大" },
  { code: "AU", label: "澳大利亚" },
]

export const ROBOTS_TAG_HEADER =
  "noindex, nofollow, noarchive, nosnippet, noimageindex"

const PROXY_CLIENT_PATTERNS = [
  "sing-box",
  "sfi/",
  "sfa/",
  "sfm/",
  "clash",
  "mihomo",
  "flclash",
  "stash",
  "shadowrocket",
  "v2ray",
  "hiddify",
  "nekobox",
  "nekoray",
  "quantumult",
  "surge",
  "loon",
  "karing",
  "shadowsocks",
  "passwall",
  "openclash",
  "metacubex",
]

const KNOWN_BOT_SIGNATURES = [
  // Search engines
  "googlebot",
  "bingbot",
  "baiduspider",
  "yandexbot",
  "duckduckbot",
  "slurp",
  "sogou",
  "360spider",
  "bytespider",
  "applebot",
  "petalbot",
  "naverbot",
  "seznambot",
  "qwantify",
  "yisouspider",
  // AI crawlers
  "gptbot",
  "chatgpt-user",
  "oai-searchbot",
  "claudebot",
  "anthropic-ai",
  "perplexitybot",
  "ccbot",
  "amazonbot",
  "meta-externalagent",
  "diffbot",
  "omgili",
  // Link preview bots
  "telegrambot",
  "discordbot",
  "slackbot",
  "twitterbot",
  "facebookexternalhit",
  "whatsapp",
  "linkedinbot",
  "line-poker",
  // SEO / scanners / headless
  "ahrefsbot",
  "semrushbot",
  "mj12bot",
  "dotbot",
  "blexbot",
  "dataforseobot",
  "censysinspect",
  "shodan",
  "zgrab",
  "masscan",
  "nuclei",
  "sqlmap",
  "nikto",
  "nessus",
  "acunetix",
  "headlesschrome",
  "phantomjs",
  "puppeteer",
  "playwright",
  "selenium",
]

const GENERIC_BOT_REGEX = /\b(bot|crawler|spider|scraper)\b/i

export function normalizeCountryCodes(codes: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of codes) {
    const code = raw.trim().toUpperCase()
    if (/^[A-Z]{2}$/.test(code) && code !== "XX" && code !== "T1" && !seen.has(code)) {
      seen.add(code)
      result.push(code)
    }
  }
  return result
}

export function normalizeCustomBlockedUAs(uas: unknown[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of uas) {
    if (typeof item !== "string") continue
    const trimmed = item.trim().slice(0, 128)
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      result.push(trimmed)
      if (result.length >= 100) break
    }
  }
  return result
}

export function isProxyClientUserAgent(ua: string): boolean {
  const lower = ua.toLowerCase()
  return PROXY_CLIENT_PATTERNS.some((pattern) => lower.includes(pattern))
}

export function isBlockedBotUserAgent(ua: string): boolean {
  const trimmed = ua.trim()
  if (!trimmed) return false
  if (isProxyClientUserAgent(trimmed)) return false

  const lower = trimmed.toLowerCase()
  if (KNOWN_BOT_SIGNATURES.some((sig) => lower.includes(sig))) {
    return true
  }

  return GENERIC_BOT_REGEX.test(trimmed)
}

export type AccessPolicyResult =
  | { allowed: true }
  | { allowed: false; reason: string }

export function evaluateAccessPolicy(
  headers: Headers,
  settings: SecuritySettings
): AccessPolicyResult {
  const ua = (headers.get("user-agent") ?? "").trim()

  if (settings.blockEmptyUserAgent && !ua) {
    return { allowed: false, reason: "empty-ua" }
  }

  if (ua && settings.customBlockedUAs.length > 0) {
    const lowerUa = ua.toLowerCase()
    const matchedCustom = settings.customBlockedUAs.some((kw) => {
      const pattern = kw.trim().toLowerCase()
      return pattern.length > 0 && lowerUa.includes(pattern)
    })
    if (matchedCustom) {
      return { allowed: false, reason: "custom-ua" }
    }
  }

  if (settings.blockBots && isBlockedBotUserAgent(ua)) {
    return { allowed: false, reason: "bot" }
  }

  const country = (headers.get("cf-ipcountry") ?? "").trim().toUpperCase()

  if (settings.blockTor && country === "T1") {
    return { allowed: false, reason: "tor" }
  }

  if (settings.geoMode !== "disabled") {
    if (!country || country === "XX") {
      if (!settings.allowUnknownCountry) {
        return { allowed: false, reason: "unknown-country" }
      }
      return { allowed: true }
    }

    if (
      settings.geoMode === "allowlist" &&
      !settings.geoCountries.includes(country)
    ) {
      return { allowed: false, reason: "geo-allowlist" }
    }

    if (
      settings.geoMode === "blocklist" &&
      settings.geoCountries.includes(country)
    ) {
      return { allowed: false, reason: "geo-blocklist" }
    }
  }

  return { allowed: true }
}
