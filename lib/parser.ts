import {
  isAlias,
  isMap,
  isScalar,
  isSeq,
  parse as parseYaml,
  parseDocument,
  Scalar,
  stringify as stringifyYaml,
  visit,
  YAMLParseError,
} from "yaml"

import type { ConfigIssue, ConfigStats, ProxyCore } from "@/lib/types"

export type ParseResult =
  | { ok: true; data: unknown }
  | {
      ok: false
      error: {
        message: string
        line?: number
        column?: number
      }
    }

const SINGBOX_NON_NODE_OUTBOUNDS = new Set([
  "direct",
  "block",
  "dns",
  "selector",
  "urltest",
])

const SINGBOX_GROUP_OUTBOUNDS = new Set(["selector", "urltest"])

const MIHOMO_BUILTIN_TARGETS = new Set([
  "DIRECT",
  "REJECT",
  "REJECT-DROP",
  "COMPATIBLE",
  "PASS",
])

const V2RAY_SCHEMES = new Set([
  "vless",
  "vmess",
  "trojan",
  "ss",
  "ssr",
  "hysteria2",
  "hy2",
  "hysteria",
  "tuic",
  "anytls",
  "wireguard",
  "wg",
  "socks",
  "socks5",
  "http",
  "https",
])

const V2RAY_SCHEME_ALIASES: Record<string, string> = {
  hy2: "hysteria2",
  wg: "wireguard",
  socks5: "socks",
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function getLineColFromOffset(text: string, offset: number): { line: number; column: number } {
  const bounded = Math.max(0, Math.min(offset, text.length))
  const lines = text.slice(0, bounded).split("\n")
  return {
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
  }
}

function extractJsonErrorLocation(
  content: string,
  error: unknown
): { message: string; line?: number; column?: number } {
  const message = error instanceof Error ? error.message : "JSON 解析失败"

  const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message)
  if (lineColMatch) {
    return {
      message,
      line: Number(lineColMatch[1]),
      column: Number(lineColMatch[2]),
    }
  }

  const posMatch = /position\s+(\d+)/i.exec(message)
  if (posMatch) {
    const loc = getLineColFromOffset(content, Number(posMatch[1]))
    return { message, line: loc.line, column: loc.column }
  }

  return { message }
}

export function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const chunkSize = 0x8000
  const chunks: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
  }
  return btoa(chunks.join(""))
}

export function decodeUtf8Base64(base64: string): string | null {
  try {
    const normalized = base64.trim().replace(/-/g, "+").replace(/_/g, "/")
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "="
    )
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i)
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

function extractUriScheme(line: string): string | null {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//.exec(line.trim())
  return match ? match[1].toLowerCase() : null
}

function hasV2rayUriLines(text: string): boolean {
  const lines = text.split(/\r?\n/)
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith("#")) continue
    const scheme = extractUriScheme(line)
    if (scheme && V2RAY_SCHEMES.has(scheme)) {
      return true
    }
  }
  return false
}

export function isLikelyBase64V2ray(content: string): boolean {
  const compact = content.trim()
  if (!compact || compact.includes("://") || /\s/.test(compact)) {
    return false
  }
  if (!/^[A-Za-z0-9+/_=-]+$/.test(compact)) {
    return false
  }
  const decoded = decodeUtf8Base64(compact)
  return decoded !== null && hasV2rayUriLines(decoded)
}

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/**
 * Strip // line comments, /* block comments * /, and trailing commas from JSONC
 * while preserving line count and never touching string literals (e.g. "https://...").
 */
export function stripJsoncCommentsAndTrailingCommas(input: string): string {
  const out: string[] = []
  let i = 0
  const len = input.length

  while (i < len) {
    const ch = input[i]

    // String literal
    if (ch === '"') {
      out.push(ch)
      i += 1
      while (i < len) {
        const c = input[i]
        out.push(c)
        if (c === "\\" && i + 1 < len) {
          i += 1
          out.push(input[i])
          i += 1
          continue
        }
        i += 1
        if (c === '"') break
      }
      continue
    }

    // Line comment //
    if (ch === "/" && input[i + 1] === "/") {
      i += 2
      while (i < len && input[i] !== "\n" && input[i] !== "\r") {
        i += 1
      }
      continue
    }

    // Block comment /* ... */
    if (ch === "/" && input[i + 1] === "*") {
      i += 2
      while (i < len) {
        if (input[i] === "*" && input[i + 1] === "/") {
          i += 2
          break
        }
        if (input[i] === "\n") {
          out.push("\n")
        }
        i += 1
      }
      continue
    }

    // Trailing comma before } or ]
    if (ch === ",") {
      let j = i + 1
      let isTrailing = false
      while (j < len) {
        const next = input[j]
        if (next === " " || next === "\t" || next === "\r" || next === "\n") {
          j += 1
          continue
        }
        if (next === "/" && input[j + 1] === "/") {
          j += 2
          while (j < len && input[j] !== "\n" && input[j] !== "\r") j += 1
          continue
        }
        if (next === "/" && input[j + 1] === "*") {
          j += 2
          while (j < len && !(input[j] === "*" && input[j + 1] === "/")) j += 1
          j += 2
          continue
        }
        if (next === "}" || next === "]") {
          isTrailing = true
        }
        break
      }
      if (isTrailing) {
        i += 1
        continue
      }
    }

    out.push(ch)
    i += 1
  }

  return out.join("")
}

export function decodeV2rayContent(content: string): {
  text: string
  wasBase64: boolean
} {
  const clean = stripBom(content)
  const compact = clean.trim()
  if (
    compact &&
    !compact.includes("://") &&
    !/\s/.test(compact) &&
    /^[A-Za-z0-9+/_=-]+$/.test(compact)
  ) {
    const decoded = decodeUtf8Base64(compact)
    if (decoded !== null && hasV2rayUriLines(decoded)) {
      return { text: stripBom(decoded), wasBase64: true }
    }
  }
  return { text: clean, wasBase64: false }
}

function startsWithJsonObject(trimmed: string): boolean {
  if (trimmed.startsWith("{")) {
    return true
  }
  if (trimmed.startsWith("//") || trimmed.startsWith("/*")) {
    const stripped = stripJsoncCommentsAndTrailingCommas(trimmed).trimStart()
    return stripped.startsWith("{")
  }
  return false
}

/**
 * Parse raw configuration text according to the target client type.
 */
export function parseConfigText(content: string, core: ProxyCore): ParseResult {
  const cleaned = stripBom(content)
  const trimmed = cleaned.trim()
  if (!trimmed) {
    return {
      ok: false,
      error: { message: "配置内容为空", line: 1, column: 1 },
    }
  }

  if (core === "v2ray") {
    const { text } = decodeV2rayContent(cleaned)
    return { ok: true, data: text }
  }

  if (core === "singbox") {
    // sing-box is natively JSON / JSONC, gracefully fall back to YAML if not JSON-like
    if (startsWithJsonObject(trimmed) || trimmed.startsWith("[")) {
      try {
        return { ok: true, data: JSON.parse(cleaned) }
      } catch {
        const stripped = stripJsoncCommentsAndTrailingCommas(cleaned)
        try {
          return { ok: true, data: JSON.parse(stripped) }
        } catch (err) {
          return { ok: false, error: extractJsonErrorLocation(stripped, err) }
        }
      }
    }
  }

  if (core === "mihomo" || core === "singbox") {
    try {
      const data = parseYaml(cleaned)
      return { ok: true, data }
    } catch (err) {
      if (err instanceof YAMLParseError) {
        const pos = err.linePos?.[0]
        return {
          ok: false,
          error: {
            message: err.message,
            line: pos?.line,
            column: pos?.col,
          },
        }
      }
      return {
        ok: false,
        error: {
          message: err instanceof Error ? err.message : "配置解析失败",
        },
      }
    }
  }

  // custom: accept any non-empty text
  return { ok: true, data: cleaned }
}

/**
 * Infer whether a parsed object belongs to sing-box or mihomo.
 */
export function detectCore(parsed: unknown): ProxyCore | "unknown" {
  if (!isRecord(parsed)) return "unknown"

  const hasSingboxSignals =
    Array.isArray(parsed.outbounds) ||
    Array.isArray(parsed.inbounds) ||
    (isRecord(parsed.route) &&
      (Array.isArray(parsed.route.rules) || Array.isArray(parsed.route.rule_set)))

  const hasMihomoSignals =
    Array.isArray(parsed.proxies) ||
    Array.isArray(parsed["proxy-groups"]) ||
    isRecord(parsed["proxy-providers"]) ||
    typeof parsed["mixed-port"] === "number" ||
    Array.isArray(parsed.rules)

  if (hasSingboxSignals && !hasMihomoSignals) return "singbox"
  if (hasMihomoSignals && !hasSingboxSignals) return "mihomo"
  if (Array.isArray(parsed.outbounds)) return "singbox"
  if (Array.isArray(parsed.proxies) || Array.isArray(parsed["proxy-groups"])) return "mihomo"

  return "unknown"
}

/**
 * Infer target client format from raw content and optional filename.
 */
export function detectClientFromContent(
  content: string,
  filename?: string
): ProxyCore {
  const cleaned = stripBom(content)
  if (hasV2rayUriLines(cleaned) || isLikelyBase64V2ray(cleaned)) {
    return "v2ray"
  }

  const trimmed = cleaned.trimStart()
  if (startsWithJsonObject(trimmed)) {
    try {
      const parsed = JSON.parse(cleaned)
      const detected = detectCore(parsed)
      if (detected !== "unknown") return detected
      return "singbox"
    } catch {
      try {
        const parsed = JSON.parse(stripJsoncCommentsAndTrailingCommas(cleaned))
        const detected = detectCore(parsed)
        if (detected !== "unknown") return detected
      } catch {
        // Ignore JSONC parse error and assume sing-box JSON
      }
      return "singbox"
    }
  }

  try {
    const parsed = parseYaml(cleaned)
    const detected = detectCore(parsed)
    if (detected !== "unknown") return detected
  } catch {
    // Ignore parse error and fallback
  }

  if (filename) {
    const lower = filename.toLowerCase()
    if (lower.endsWith(".json") || lower.endsWith(".jsonc")) return "singbox"
    if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "mihomo"
  }

  return "custom"
}

function analyzeSingbox(
  parsed: Record<string, unknown>,
  issues: ConfigIssue[]
): Omit<ConfigStats, "valid" | "detectedCore" | "issues"> {
  const protocols: Record<string, number> = {}
  let nodeCount = 0
  let groupCount = 0

  const outbounds = Array.isArray(parsed.outbounds) ? parsed.outbounds : []
  const inbounds = Array.isArray(parsed.inbounds) ? parsed.inbounds : []
  const route = isRecord(parsed.route) ? parsed.route : null
  const rules = route && Array.isArray(route.rules) ? route.rules : []
  const ruleSets = route && Array.isArray(route.rule_set) ? route.rule_set : []

  if (outbounds.length === 0) {
    issues.push({
      severity: "warning",
      message: "未检测到 outbounds 出站列表或列表为空",
    })
  }

  const definedTags = new Set<string>()
  const duplicateTags = new Set<string>()

  for (const item of outbounds) {
    if (!isRecord(item)) continue
    const type = typeof item.type === "string" ? item.type.trim().toLowerCase() : ""
    const tag = typeof item.tag === "string" ? item.tag.trim() : ""

    if (tag) {
      if (definedTags.has(tag)) {
        duplicateTags.add(tag)
      }
      definedTags.add(tag)
    }

    if (SINGBOX_GROUP_OUTBOUNDS.has(type)) {
      groupCount += 1
    } else if (type && !SINGBOX_NON_NODE_OUTBOUNDS.has(type)) {
      nodeCount += 1
      protocols[type] = (protocols[type] ?? 0) + 1
    }
  }

  for (const tag of duplicateTags) {
    issues.push({
      severity: "warning",
      message: `outbounds 中存在重复 tag: "${tag}"`,
    })
  }

  for (const item of outbounds) {
    if (!isRecord(item)) continue
    const type = typeof item.type === "string" ? item.type.trim().toLowerCase() : ""
    const tag = typeof item.tag === "string" ? item.tag.trim() : "(未命名分组)"

    if (SINGBOX_GROUP_OUTBOUNDS.has(type) && Array.isArray(item.outbounds)) {
      for (const ref of item.outbounds) {
        if (typeof ref === "string" && !definedTags.has(ref)) {
          issues.push({
            severity: "warning",
            message: `分组 "${tag}" 引用了不存在的 outbound tag: "${ref}"`,
          })
        }
      }
    }
  }

  return {
    nodeCount,
    groupCount,
    ruleCount: rules.length,
    ruleSetCount: ruleSets.length,
    inboundCount: inbounds.length,
    protocols,
  }
}

function analyzeMihomo(
  parsed: Record<string, unknown>,
  issues: ConfigIssue[]
): Omit<ConfigStats, "valid" | "detectedCore" | "issues"> {
  const protocols: Record<string, number> = {}

  const proxies = Array.isArray(parsed.proxies) ? parsed.proxies : []
  const proxyGroups = Array.isArray(parsed["proxy-groups"]) ? parsed["proxy-groups"] : []
  const rules = Array.isArray(parsed.rules) ? parsed.rules : []
  const proxyProviders = isRecord(parsed["proxy-providers"]) ? parsed["proxy-providers"] : null
  const ruleProviders = isRecord(parsed["rule-providers"]) ? parsed["rule-providers"] : null

  const providerCount =
    (proxyProviders ? Object.keys(proxyProviders).length : 0) +
    (ruleProviders ? Object.keys(ruleProviders).length : 0)

  if (proxies.length === 0 && !proxyProviders) {
    issues.push({
      severity: "warning",
      message: "未检测到 proxies 节点列表或 proxy-providers",
    })
  }

  const proxyNames = new Set<string>()
  const duplicateNames = new Set<string>()

  for (const proxy of proxies) {
    if (!isRecord(proxy)) continue
    const name = typeof proxy.name === "string" ? proxy.name.trim() : ""
    const type = typeof proxy.type === "string" ? proxy.type.trim().toLowerCase() : "unknown"

    if (name) {
      if (proxyNames.has(name)) {
        duplicateNames.add(name)
      }
      proxyNames.add(name)
    }

    protocols[type] = (protocols[type] ?? 0) + 1
  }

  for (const name of duplicateNames) {
    issues.push({
      severity: "warning",
      message: `proxies 中存在重复节点名称: "${name}"`,
    })
  }

  const groupNames = new Set<string>()
  for (const group of proxyGroups) {
    if (!isRecord(group)) continue
    if (typeof group.name === "string" && group.name.trim()) {
      groupNames.add(group.name.trim())
    }
  }

  for (const group of proxyGroups) {
    if (!isRecord(group)) continue
    const groupName = typeof group.name === "string" ? group.name.trim() : "(未命名分组)"

    const hasDynamicMembers =
      (Array.isArray(group.use) && group.use.length > 0) ||
      group["include-all"] === true ||
      group["include-all-proxies"] === true

    if (hasDynamicMembers || !Array.isArray(group.proxies)) continue

    for (const ref of group.proxies) {
      if (typeof ref !== "string") continue
      const target = ref.trim()
      if (
        target &&
        !MIHOMO_BUILTIN_TARGETS.has(target) &&
        !proxyNames.has(target) &&
        !groupNames.has(target)
      ) {
        issues.push({
          severity: "warning",
          message: `代理组 "${groupName}" 引用了未定义的节点或分组: "${target}"`,
        })
      }
    }
  }

  const listenerCount = Array.isArray(parsed.listeners) ? parsed.listeners.length : 0
  const hasPortInbound =
    typeof parsed["mixed-port"] === "number" ||
    typeof parsed.port === "number" ||
    typeof parsed["socks-port"] === "number" ||
    typeof parsed["redir-port"] === "number" ||
    typeof parsed["tproxy-port"] === "number"

  return {
    nodeCount: proxies.length,
    groupCount: proxyGroups.length,
    ruleCount: rules.length,
    ruleSetCount: providerCount,
    inboundCount: listenerCount > 0 ? listenerCount : hasPortInbound ? 1 : 0,
    protocols,
  }
}

function extractV2rayNodeName(line: string, scheme: string): string | null {
  if (scheme === "vmess") {
    const payload = line.slice("vmess://".length).trim()
    const decoded = decodeUtf8Base64(payload)
    if (decoded) {
      try {
        const obj = JSON.parse(decoded) as Record<string, unknown>
        if (typeof obj.ps === "string" && obj.ps.trim()) {
          return obj.ps.trim()
        }
      } catch {
        // Fallback to fragment check
      }
    }
  }

  const hashIdx = line.indexOf("#")
  if (hashIdx !== -1) {
    const rawRemark = line.slice(hashIdx + 1).trim()
    if (!rawRemark) return null
    try {
      return decodeURIComponent(rawRemark)
    } catch {
      return rawRemark
    }
  }

  return null
}

function analyzeV2ray(content: string): ConfigStats {
  const trimmed = content.trim()
  if (!trimmed) {
    return {
      valid: false,
      detectedCore: "unknown",
      nodeCount: 0,
      groupCount: 0,
      ruleCount: 0,
      ruleSetCount: 0,
      inboundCount: 0,
      protocols: {},
      issues: [{ severity: "error", message: "配置内容为空", line: 1, column: 1 }],
      isBase64Encoded: false,
    }
  }

  const { text, wasBase64 } = decodeV2rayContent(content)
  const lines = text.split(/\r?\n/)
  const protocols: Record<string, number> = {}
  const issues: ConfigIssue[] = []
  const seenNames = new Set<string>()
  const duplicateNames = new Set<string>()
  let nodeCount = 0

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx].trim()
    if (!line || line.startsWith("#")) continue

    const scheme = extractUriScheme(line)
    if (!scheme || !V2RAY_SCHEMES.has(scheme)) {
      issues.push({
        severity: "warning",
        message: `第 ${idx + 1} 行不是有效的节点链接（支持 vless/vmess/trojan/ss/hysteria2/tuic 等）`,
        line: wasBase64 ? undefined : idx + 1,
      })
      continue
    }

    const normalized = V2RAY_SCHEME_ALIASES[scheme] ?? scheme
    nodeCount += 1
    protocols[normalized] = (protocols[normalized] ?? 0) + 1

    const nodeName = extractV2rayNodeName(line, scheme)
    if (nodeName) {
      if (seenNames.has(nodeName)) {
        duplicateNames.add(nodeName)
      }
      seenNames.add(nodeName)
    }
  }

  for (const name of duplicateNames) {
    issues.push({
      severity: "warning",
      message: `节点列表中存在重复名称: "${name}"`,
    })
  }

  if (nodeCount === 0) {
    issues.unshift({
      severity: "error",
      message: "未检测到有效的节点 URI（如 vless://、vmess://、trojan://、ss://、hysteria2://）",
      line: 1,
    })
  }

  return {
    valid: nodeCount > 0,
    detectedCore: nodeCount > 0 ? "v2ray" : "unknown",
    nodeCount,
    groupCount: 0,
    ruleCount: 0,
    ruleSetCount: 0,
    inboundCount: 0,
    protocols,
    issues,
    isBase64Encoded: wasBase64,
  }
}

function analyzeCustom(content: string): ConfigStats {
  const trimmed = content.trim()
  if (!trimmed) {
    return {
      valid: false,
      detectedCore: "unknown",
      nodeCount: 0,
      groupCount: 0,
      ruleCount: 0,
      ruleSetCount: 0,
      inboundCount: 0,
      protocols: {},
      issues: [{ severity: "error", message: "配置内容为空", line: 1, column: 1 }],
    }
  }

  const detectedCore = detectClientFromContent(content)
  const issues: ConfigIssue[] = []
  if (detectedCore !== "custom") {
    issues.push({
      severity: "warning",
      message: `当前内容看起来更像 ${detectedCore} 订阅格式，可切换对应客户端以获得完整解析`,
    })
  }

  const nonEmptyLines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("//") && !l.startsWith(";"))

  return {
    valid: true,
    detectedCore,
    nodeCount: 0,
    groupCount: 0,
    ruleCount: nonEmptyLines.length,
    ruleSetCount: 0,
    inboundCount: 0,
    protocols: {},
    issues,
  }
}

/**
 * Parse and analyze a subscription configuration for the specified client type.
 */
export function analyzeConfig(content: string, core: ProxyCore): ConfigStats {
  if (core === "v2ray") {
    return analyzeV2ray(content)
  }

  if (core === "custom") {
    return analyzeCustom(content)
  }

  const parsedResult = parseConfigText(content, core)
  if (!parsedResult.ok) {
    return {
      valid: false,
      detectedCore: "unknown",
      nodeCount: 0,
      groupCount: 0,
      ruleCount: 0,
      ruleSetCount: 0,
      inboundCount: 0,
      protocols: {},
      issues: [
        {
          severity: "error",
          message: parsedResult.error.message,
          line: parsedResult.error.line,
          column: parsedResult.error.column,
        },
      ],
    }
  }

  if (!isRecord(parsedResult.data)) {
    return {
      valid: false,
      detectedCore: "unknown",
      nodeCount: 0,
      groupCount: 0,
      ruleCount: 0,
      ruleSetCount: 0,
      inboundCount: 0,
      protocols: {},
      issues: [
        {
          severity: "error",
          message: "配置根节点必须是对象结构（JSON Object 或 YAML Mapping）",
          line: 1,
          column: 1,
        },
      ],
    }
  }

  const parsed = parsedResult.data
  const detectedCore = detectCore(parsed)
  const issues: ConfigIssue[] = []

  if (detectedCore !== "unknown" && detectedCore !== core) {
    issues.push({
      severity: "warning",
      message: `当前内容看起来更像 ${detectedCore} 配置，但订阅客户端设置为 ${core}`,
    })
  }

  const metrics =
    core === "singbox"
      ? analyzeSingbox(parsed, issues)
      : analyzeMihomo(parsed, issues)

  return {
    valid: true,
    detectedCore,
    ...metrics,
    issues,
  }
}

const YAML_SPECIAL_PREFIX_RE = /^[+*!@`&%?~#,:[\]{}|>-]/
const YAML_BOOL_NULL_RE = /^(y|yes|n|no|on|off|true|false|null|~)$/i
const YAML_NUMERIC_LIKE_RE = /^[+-]?(?:\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|0[xXoObB][0-9a-fA-F_]+|\d+:\d+(?::\d+)*)$/

function needsSafeYamlQuoting(value: string): boolean {
  if (value.length === 0) return true
  if (value !== value.trim()) return true
  if (YAML_SPECIAL_PREFIX_RE.test(value)) return true
  if (YAML_BOOL_NULL_RE.test(value)) return true
  if (YAML_NUMERIC_LIKE_RE.test(value)) return true
  if (value.includes(": ") || value.includes(" #")) return true
  return false
}

function formatYamlSafely(
  content: string
): { ok: true; formatted: string } | { ok: false; error: string } {
  const doc = parseDocument(stripBom(content), { keepSourceTokens: false })
  if (doc.errors.length > 0) {
    return { ok: false, error: doc.errors[0].message }
  }

  // Collect defined YAML anchors so real aliases are preserved
  const definedAnchors = new Set<string>()
  visit(doc, {
    Node(_key, node) {
      if ("anchor" in node && typeof node.anchor === "string" && node.anchor) {
        definedAnchors.add(node.anchor)
      }
    },
  })

  visit(doc, {
    Node(_key, node) {
      if (isAlias(node) && !definedAnchors.has(node.source)) {
        // Unresolved alias like `*.lan` is almost always an unquoted wildcard domain
        const scalar = new Scalar(`*${node.source}`)
        scalar.type = Scalar.QUOTE_DOUBLE
        return scalar
      }
      if ((isMap(node) || isSeq(node)) && node.flow) {
        node.flow = false
      } else if (isScalar(node) && typeof node.value === "string") {
        // Keep existing quotes intact; auto-quote client-sensitive plain strings
        if (
          node.type !== Scalar.QUOTE_DOUBLE &&
          node.type !== Scalar.QUOTE_SINGLE &&
          needsSafeYamlQuoting(node.value)
        ) {
          node.type = Scalar.QUOTE_DOUBLE
        }
      }
    },
  })

  try {
    const rendered = doc.toString({ indent: 2, lineWidth: 0 })
    return {
      ok: true,
      formatted: rendered.endsWith("\n") ? rendered : `${rendered}\n`,
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "YAML 格式化失败",
    }
  }
}

type JsonToken =
  | { kind: "punct"; value: "{" | "}" | "[" | "]" | ":" | "," }
  | { kind: "string"; value: string }
  | { kind: "primitive"; value: string }
  | { kind: "comment"; value: string; isBlock: boolean }

function tokenizeJsonc(input: string): JsonToken[] {
  const tokens: JsonToken[] = []
  let i = 0
  const len = input.length

  while (i < len) {
    const ch = input[i]
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      i += 1
      continue
    }

    if (ch === "{" || ch === "}" || ch === "[" || ch === "]" || ch === ":" || ch === ",") {
      tokens.push({ kind: "punct", value: ch })
      i += 1
      continue
    }

    if (ch === '"') {
      const start = i
      i += 1
      while (i < len) {
        if (input[i] === "\\" && i + 1 < len) {
          i += 2
          continue
        }
        if (input[i] === '"') {
          i += 1
          break
        }
        i += 1
      }
      tokens.push({ kind: "string", value: input.slice(start, i) })
      continue
    }

    if (ch === "/" && input[i + 1] === "/") {
      const start = i
      i += 2
      while (i < len && input[i] !== "\n" && input[i] !== "\r") i += 1
      tokens.push({ kind: "comment", value: input.slice(start, i), isBlock: false })
      continue
    }

    if (ch === "/" && input[i + 1] === "*") {
      const start = i
      i += 2
      while (i < len && !(input[i] === "*" && input[i + 1] === "/")) i += 1
      i = Math.min(len, i + 2)
      tokens.push({ kind: "comment", value: input.slice(start, i), isBlock: true })
      continue
    }

    const start = i
    while (
      i < len &&
      !/[\s{}\[\]:,"]/.test(input[i]) &&
      !(input[i] === "/" && (input[i + 1] === "/" || input[i + 1] === "*"))
    ) {
      i += 1
    }
    tokens.push({ kind: "primitive", value: input.slice(start, i) })
  }

  return tokens
}

/**
 * Lossless JSON / JSONC formatter: preserves comments and exact string/number literals
 * while normalizing 2-space indentation and stripping invalid trailing commas.
 */
function formatJsonSafely(
  content: string
): { ok: true; formatted: string } | { ok: false; error: string } {
  const cleaned = stripBom(content)
  const parsed = parseConfigText(cleaned, "singbox")
  if (!parsed.ok) {
    return { ok: false, error: parsed.error.message }
  }

  const trimmed = cleaned.trimStart()
  if (!startsWithJsonObject(trimmed) && !trimmed.startsWith("[")) {
    return formatYamlSafely(cleaned)
  }

  const rawTokens = tokenizeJsonc(cleaned)
  // Strip trailing commas before } or ] (ignoring comments between comma and bracket)
  const tokens: JsonToken[] = []
  for (let i = 0; i < rawTokens.length; i += 1) {
    const tok = rawTokens[i]
    if (tok.kind === "punct" && tok.value === ",") {
      let nextIdx = i + 1
      while (nextIdx < rawTokens.length && rawTokens[nextIdx].kind === "comment") {
        nextIdx += 1
      }
      const nextTok = rawTokens[nextIdx]
      if (nextTok && nextTok.kind === "punct" && (nextTok.value === "}" || nextTok.value === "]")) {
        continue
      }
    }
    tokens.push(tok)
  }

  const out: string[] = []
  let indent = 0
  const pad = () => "  ".repeat(indent)

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]
    const prev = i > 0 ? tokens[i - 1] : null
    const next = i + 1 < tokens.length ? tokens[i + 1] : null

    if (tok.kind === "comment") {
      if (prev && prev.kind !== "comment") {
        const lastOut = out[out.length - 1] ?? ""
        if (!lastOut.endsWith("\n")) {
          out.push(" ")
        }
      }
      out.push(tok.value)
      if (next) {
        out.push("\n" + pad())
      }
      continue
    }

    if (tok.kind === "punct") {
      if (tok.value === "{" || tok.value === "[") {
        const closing = tok.value === "{" ? "}" : "]"
        if (next && next.kind === "punct" && next.value === closing) {
          out.push(tok.value, closing)
          i += 1
          continue
        }
        out.push(tok.value)
        indent += 1
        out.push("\n" + pad())
        continue
      }

      if (tok.value === "}" || tok.value === "]") {
        indent = Math.max(0, indent - 1)
        const lastOut = out[out.length - 1] ?? ""
        if (lastOut.endsWith("\n" + "  ".repeat(indent + 1))) {
          out[out.length - 1] = "\n" + pad()
        } else {
          out.push("\n" + pad())
        }
        out.push(tok.value)
        continue
      }

      if (tok.value === ":") {
        out.push(": ")
        continue
      }

      if (tok.value === ",") {
        out.push(",")
        if (next && next.kind === "comment") {
          // Keep inline comment on the same line after comma
          continue
        }
        out.push("\n" + pad())
        continue
      }
    }

    out.push(tok.value)
  }

  return { ok: true, formatted: out.join("").trimEnd() + "\n" }
}

function formatV2raySafely(content: string): string {
  const { text } = decodeV2rayContent(content)
  const lines = text.replace(/\r\n?/g, "\n").split("\n")
  const result: string[] = []
  let prevBlank = true

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) {
      if (!prevBlank) {
        result.push("")
        prevBlank = true
      }
      continue
    }
    result.push(line)
    prevBlank = false
  }

  while (result.length > 0 && result[result.length - 1] === "") {
    result.pop()
  }

  return result.length > 0 ? `${result.join("\n")}\n` : ""
}

/**
 * Pretty-format or normalize subscription content for the target client.
 */
export function formatConfigText(
  content: string,
  core: ProxyCore
): { ok: true; formatted: string } | { ok: false; error: string } {
  if (core === "v2ray") {
    return { ok: true, formatted: formatV2raySafely(content) }
  }

  if (core === "custom") {
    const cleaned = stripBom(content)
    const trimmed = cleaned.trim()
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      const jsonFormatted = formatJsonSafely(cleaned)
      if (jsonFormatted.ok) return jsonFormatted
    }
    return {
      ok: true,
      formatted:
        cleaned
          .replace(/\r\n?/g, "\n")
          .split("\n")
          .map((l) => l.trimEnd())
          .join("\n")
          .trimEnd() + "\n",
    }
  }

  if (core === "mihomo") {
    return formatYamlSafely(content)
  }

  return formatJsonSafely(content)
}

/**
 * Return a minimal valid starter configuration template for the given client.
 */
export function getStarterTemplate(core: ProxyCore): string {
  if (core === "singbox") {
    return (
      JSON.stringify(
        {
          log: { level: "info" },
          inbounds: [
            {
              type: "mixed",
              tag: "mixed-in",
              listen: "127.0.0.1",
              listen_port: 2080,
            },
          ],
          outbounds: [
            {
              type: "selector",
              tag: "proxy",
              outbounds: ["auto", "direct"],
            },
            {
              type: "urltest",
              tag: "auto",
              outbounds: [],
            },
            {
              type: "direct",
              tag: "direct",
            },
          ],
          route: {
            rules: [{ protocol: "dns", action: "hijack-dns" }],
            final: "proxy",
          },
        },
        null,
        2
      ) + "\n"
    )
  }

  if (core === "mihomo") {
    return stringifyYaml(
      {
        "mixed-port": 7890,
        "allow-lan": false,
        mode: "rule",
        "log-level": "info",
        proxies: [],
        "proxy-groups": [
          {
            name: "PROXY",
            type: "select",
            proxies: ["DIRECT"],
          },
        ],
        rules: ["MATCH,PROXY"],
      },
      { indent: 2, lineWidth: 0 }
    )
  }

  if (core === "v2ray") {
    return [
      "# 每行一个节点链接（以 # 开头的注释行在客户端拉取时会自动忽略，并自动 Base64 编码）",
      "# 示例：",
      "# vless://uuid@example.com:443?security=tls&type=ws#HK-01",
      "# hysteria2://password@example.com:443#US-HY2",
      "",
    ].join("\n")
  }

  return [
    "# 通用订阅配置（适用于 Surge / Loon / Quantumult X 等文本订阅）",
    "# 请在此粘贴你的完整配置文件内容",
    "",
  ].join("\n")
}
