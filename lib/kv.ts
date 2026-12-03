import { getCloudflareContext } from "@opennextjs/cloudflare"

import { analyzeConfig, getStarterTemplate } from "@/lib/parser"
import {
  DEFAULT_SECURITY_SETTINGS,
  normalizeCountryCodes,
  normalizeCustomBlockedUAs,
} from "@/lib/security"
import { generateRandomToken, validateToken } from "@/lib/token"
import {
  isGeoRestrictionMode,
  type ProxyCore,
  type SecuritySettings,
  type SubscriptionDetail,
  type SubscriptionMeta,
  type SubscriptionSummary,
} from "@/lib/types"

const META_PREFIX = "sub:meta:"
const CONTENT_PREFIX = "sub:content:"
const TOKEN_PREFIX = "sub:token:"
const SECURITY_SETTINGS_KEY = "sys:security"

export const MAX_SUBSCRIPTION_NAME_LENGTH = 120
export const MAX_SUBSCRIPTION_DESCRIPTION_LENGTH = 500
export const MAX_SUBSCRIPTION_CONTENT_BYTES = 4 * 1024 * 1024 // 4 MiB
export const MAX_SUBSCRIPTION_TAGS = 12
export const MAX_TAG_LENGTH = 32

export class KvStorageError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.name = "KvStorageError"
    this.status = status
  }
}

async function getKv(): Promise<KVNamespace> {
  const { env } = await getCloudflareContext({ async: true })
  if (!env?.KV) {
    throw new KvStorageError(
      "未找到 Cloudflare KV 绑定 (KV)，请检查 wrangler.jsonc 配置",
      500
    )
  }
  return env.KV
}

function metaKey(id: string): string {
  return `${META_PREFIX}${id}`
}

function contentKey(id: string): string {
  return `${CONTENT_PREFIX}${id}`
}

function tokenKey(token: string): string {
  return `${TOKEN_PREFIX}${token}`
}

function computeSizeBytes(text: string): number {
  return new TextEncoder().encode(text).byteLength
}

function normalizeTags(tags?: string[]): string[] {
  if (!Array.isArray(tags)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of tags) {
    if (typeof raw !== "string") continue
    const tag = raw.trim().slice(0, MAX_TAG_LENGTH)
    if (tag && !seen.has(tag)) {
      seen.add(tag)
      result.push(tag)
      if (result.length >= MAX_SUBSCRIPTION_TAGS) break
    }
  }
  return result
}

function validateSubscriptionFields(fields: {
  name?: string
  description?: string
  contentBytes?: number
}): void {
  if (fields.name !== undefined && fields.name.length > MAX_SUBSCRIPTION_NAME_LENGTH) {
    throw new KvStorageError(
      `订阅名称不能超过 ${MAX_SUBSCRIPTION_NAME_LENGTH} 个字符`,
      400
    )
  }
  if (
    fields.description !== undefined &&
    fields.description.length > MAX_SUBSCRIPTION_DESCRIPTION_LENGTH
  ) {
    throw new KvStorageError(
      `订阅备注不能超过 ${MAX_SUBSCRIPTION_DESCRIPTION_LENGTH} 个字符`,
      400
    )
  }
  if (
    fields.contentBytes !== undefined &&
    fields.contentBytes > MAX_SUBSCRIPTION_CONTENT_BYTES
  ) {
    throw new KvStorageError("配置内容体积超过 4 MB 上限", 413)
  }
}

/**
 * Build a compact KV metadata payload guaranteed to stay well under Cloudflare's 1024-byte limit.
 */
export function toSummary(meta: SubscriptionMeta): SubscriptionSummary {
  const topProtocols: Array<[string, number]> = Object.entries(meta.stats.protocols)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([proto, count]) => [proto.slice(0, 24), count])

  const warningCount = meta.stats.issues.filter((i) => i.severity === "warning").length
  const errorCount = meta.stats.issues.filter((i) => i.severity === "error").length

  const summary: SubscriptionSummary = {
    id: meta.id,
    name: meta.name.slice(0, 80),
    core: meta.core,
    token: meta.token.slice(0, 128),
    enabled: meta.enabled,
    tags: meta.tags.slice(0, 4).map((t) => t.slice(0, 20)),
    nodeCount: meta.stats.nodeCount,
    ruleCount: meta.stats.ruleCount,
    topProtocols,
    valid: meta.stats.valid,
    warningCount,
    errorCount,
    sizeBytes: meta.sizeBytes,
    updatedAt: meta.updatedAt,
  }

  // Safety guard: trim tags/name/protocols if serialized metadata approaches Cloudflare's 1024-byte limit
  if (computeSizeBytes(JSON.stringify(summary)) > 900) {
    summary.tags = []
    summary.name = summary.name.slice(0, 48)
  }
  if (computeSizeBytes(JSON.stringify(summary)) > 950) {
    summary.topProtocols = []
    summary.name = summary.name.slice(0, 24)
  }

  return summary
}

async function resolveUniqueToken(
  kv: KVNamespace,
  requestedToken?: string,
  ignoreId?: string
): Promise<string> {
  if (requestedToken !== undefined && requestedToken.trim() !== "") {
    const validation = validateToken(requestedToken)
    if (!validation.ok) {
      throw new KvStorageError(validation.error, 400)
    }
    const existingOwner = await kv.get(tokenKey(validation.token), "text")
    if (existingOwner && existingOwner !== ignoreId) {
      throw new KvStorageError(`Token "${validation.token}" 已被其他订阅占用`, 409)
    }
    return validation.token
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generateRandomToken(18)
    const existingOwner = await kv.get(tokenKey(candidate), "text")
    if (!existingOwner) {
      return candidate
    }
  }

  throw new KvStorageError("生成唯一 Token 失败，请重试", 500)
}

export interface CreateSubscriptionInput {
  name: string
  core: ProxyCore
  content?: string
  token?: string
  description?: string
  tags?: string[]
  enabled?: boolean
}

export interface UpdateSubscriptionInput {
  name?: string
  core?: ProxyCore
  content?: string
  token?: string
  description?: string
  tags?: string[]
  enabled?: boolean
}

export async function listSubscriptions(): Promise<SubscriptionSummary[]> {
  const kv = await getKv()
  const items: SubscriptionSummary[] = []

  let cursor: string | undefined
  do {
    const page = await kv.list<SubscriptionSummary>({
      prefix: META_PREFIX,
      cursor,
    })

    const missingMetadataKeys: string[] = []
    for (const key of page.keys) {
      if (key.metadata) {
        items.push(key.metadata)
      } else {
        missingMetadataKeys.push(key.name)
      }
    }

    if (missingMetadataKeys.length > 0) {
      const fetched = await Promise.all(
        missingMetadataKeys.map((name) => kv.get<SubscriptionMeta>(name, "json"))
      )
      for (const full of fetched) {
        if (full) {
          items.push(toSummary(full))
        }
      }
    }

    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)

  items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return items
}

async function getSubscriptionWithKv(
  kv: KVNamespace,
  id: string
): Promise<SubscriptionDetail | null> {
  const [meta, content] = await Promise.all([
    kv.get<SubscriptionMeta>(metaKey(id), "json"),
    kv.get(contentKey(id), "text"),
  ])

  if (!meta) return null

  return {
    ...meta,
    content: content ?? "",
  }
}

export async function getSubscriptionMeta(
  id: string
): Promise<SubscriptionMeta | null> {
  const kv = await getKv()
  return kv.get<SubscriptionMeta>(metaKey(id), "json")
}

export async function getSubscription(id: string): Promise<SubscriptionDetail | null> {
  const kv = await getKv()
  return getSubscriptionWithKv(kv, id)
}

export async function createSubscription(
  input: CreateSubscriptionInput
): Promise<SubscriptionDetail> {
  const name = input.name?.trim()
  if (!name) {
    throw new KvStorageError("订阅名称不能为空", 400)
  }

  const description = input.description?.trim() ?? ""
  const content =
    input.content !== undefined && input.content !== ""
      ? input.content
      : getStarterTemplate(input.core)
  const sizeBytes = computeSizeBytes(content)

  validateSubscriptionFields({ name, description, contentBytes: sizeBytes })

  const kv = await getKv()
  const id = crypto.randomUUID()
  const token = await resolveUniqueToken(kv, input.token)

  const now = new Date().toISOString()
  const stats = analyzeConfig(content, input.core)

  const meta: SubscriptionMeta = {
    id,
    name,
    description,
    core: input.core,
    token,
    enabled: input.enabled ?? true,
    tags: normalizeTags(input.tags),
    stats,
    sizeBytes,
    createdAt: now,
    updatedAt: now,
  }

  await Promise.all([
    kv.put(tokenKey(token), id),
    kv.put(contentKey(id), content),
    kv.put(metaKey(id), JSON.stringify(meta), {
      metadata: toSummary(meta),
    }),
  ])

  return { ...meta, content }
}

export async function updateSubscription(
  id: string,
  input: UpdateSubscriptionInput
): Promise<SubscriptionDetail | null> {
  const kv = await getKv()

  const hasNewContent = input.content !== undefined
  const [existingMeta, existingContent] = await Promise.all([
    kv.get<SubscriptionMeta>(metaKey(id), "json"),
    hasNewContent ? Promise.resolve(null) : kv.get(contentKey(id), "text"),
  ])

  if (!existingMeta) return null

  const nextName = input.name !== undefined ? input.name.trim() : existingMeta.name
  if (!nextName) {
    throw new KvStorageError("订阅名称不能为空", 400)
  }

  const nextDescription =
    input.description !== undefined
      ? input.description.trim()
      : existingMeta.description
  const nextCore = input.core ?? existingMeta.core
  const nextContent = hasNewContent ? input.content! : (existingContent ?? "")
  const shouldReanalyze = hasNewContent || nextCore !== existingMeta.core
  const nextSizeBytes = hasNewContent
    ? computeSizeBytes(nextContent)
    : existingMeta.sizeBytes

  validateSubscriptionFields({
    name: nextName,
    description: nextDescription,
    contentBytes: hasNewContent ? nextSizeBytes : undefined,
  })

  let nextToken = existingMeta.token
  const tokenChanged =
    input.token !== undefined && input.token.trim() !== existingMeta.token

  if (tokenChanged) {
    nextToken = await resolveUniqueToken(kv, input.token, id)
    await kv.put(tokenKey(nextToken), id)
  }

  const nextMeta: SubscriptionMeta = {
    ...existingMeta,
    name: nextName,
    description: nextDescription,
    core: nextCore,
    token: nextToken,
    enabled: input.enabled ?? existingMeta.enabled,
    tags: input.tags !== undefined ? normalizeTags(input.tags) : existingMeta.tags,
    stats: shouldReanalyze ? analyzeConfig(nextContent, nextCore) : existingMeta.stats,
    sizeBytes: nextSizeBytes,
    updatedAt: new Date().toISOString(),
  }

  const writes: Promise<unknown>[] = [
    kv.put(metaKey(id), JSON.stringify(nextMeta), {
      metadata: toSummary(nextMeta),
    }),
  ]

  if (hasNewContent) {
    writes.push(kv.put(contentKey(id), nextContent))
  }

  await Promise.all(writes)

  if (tokenChanged) {
    await kv.delete(tokenKey(existingMeta.token))
  }

  return { ...nextMeta, content: nextContent }
}

export async function updateSubscriptionToken(
  id: string,
  customToken?: string
): Promise<SubscriptionMeta | null> {
  const kv = await getKv()
  const existingMeta = await kv.get<SubscriptionMeta>(metaKey(id), "json")
  if (!existingMeta) return null

  const nextToken = await resolveUniqueToken(kv, customToken, id)
  if (nextToken === existingMeta.token) {
    return existingMeta
  }

  await kv.put(tokenKey(nextToken), id)

  const nextMeta: SubscriptionMeta = {
    ...existingMeta,
    token: nextToken,
    updatedAt: new Date().toISOString(),
  }

  await kv.put(metaKey(id), JSON.stringify(nextMeta), {
    metadata: toSummary(nextMeta),
  })

  await kv.delete(tokenKey(existingMeta.token))

  return nextMeta
}

export async function deleteSubscription(id: string): Promise<boolean> {
  const kv = await getKv()
  const existingMeta = await kv.get<SubscriptionMeta>(metaKey(id), "json")
  if (!existingMeta) return false

  await Promise.all([
    kv.delete(metaKey(id)),
    kv.delete(contentKey(id)),
    kv.delete(tokenKey(existingMeta.token)),
  ])

  return true
}

export async function resolveSubscriptionIdByToken(
  token: string
): Promise<string | null> {
  const kv = await getKv()
  return kv.get(tokenKey(token), "text")
}

export async function resolveSubscriptionByToken(
  token: string
): Promise<SubscriptionDetail | null> {
  const kv = await getKv()
  const id = await kv.get(tokenKey(token), "text")
  if (!id) return null

  const detail = await getSubscriptionWithKv(kv, id)
  if (!detail || !detail.enabled) return null

  return detail
}

async function getSecuritySettingsWithKv(
  kv: KVNamespace
): Promise<SecuritySettings> {
  const saved = await kv.get<Partial<SecuritySettings>>(SECURITY_SETTINGS_KEY, "json")
  if (!saved) {
    return { ...DEFAULT_SECURITY_SETTINGS }
  }

  return {
    geoMode: isGeoRestrictionMode(saved.geoMode)
      ? saved.geoMode
      : DEFAULT_SECURITY_SETTINGS.geoMode,
    geoCountries: Array.isArray(saved.geoCountries)
      ? normalizeCountryCodes(saved.geoCountries)
      : [],
    blockTor:
      typeof saved.blockTor === "boolean"
        ? saved.blockTor
        : DEFAULT_SECURITY_SETTINGS.blockTor,
    allowUnknownCountry:
      typeof saved.allowUnknownCountry === "boolean"
        ? saved.allowUnknownCountry
        : DEFAULT_SECURITY_SETTINGS.allowUnknownCountry,
    blockBots:
      typeof saved.blockBots === "boolean"
        ? saved.blockBots
        : DEFAULT_SECURITY_SETTINGS.blockBots,
    blockEmptyUserAgent:
      typeof saved.blockEmptyUserAgent === "boolean"
        ? saved.blockEmptyUserAgent
        : DEFAULT_SECURITY_SETTINGS.blockEmptyUserAgent,
    customBlockedUAs: Array.isArray(saved.customBlockedUAs)
      ? normalizeCustomBlockedUAs(saved.customBlockedUAs)
      : [],
    updatedAt: typeof saved.updatedAt === "string" ? saved.updatedAt : "",
  }
}

export async function getSecuritySettings(): Promise<SecuritySettings> {
  const kv = await getKv()
  return getSecuritySettingsWithKv(kv)
}

export async function updateSecuritySettings(
  input: Partial<SecuritySettings>
): Promise<SecuritySettings> {
  const kv = await getKv()
  const current = await getSecuritySettingsWithKv(kv)

  const next: SecuritySettings = {
    geoMode: isGeoRestrictionMode(input.geoMode) ? input.geoMode : current.geoMode,
    geoCountries: Array.isArray(input.geoCountries)
      ? normalizeCountryCodes(input.geoCountries)
      : current.geoCountries,
    blockTor:
      typeof input.blockTor === "boolean" ? input.blockTor : current.blockTor,
    allowUnknownCountry:
      typeof input.allowUnknownCountry === "boolean"
        ? input.allowUnknownCountry
        : current.allowUnknownCountry,
    blockBots:
      typeof input.blockBots === "boolean" ? input.blockBots : current.blockBots,
    blockEmptyUserAgent:
      typeof input.blockEmptyUserAgent === "boolean"
        ? input.blockEmptyUserAgent
        : current.blockEmptyUserAgent,
    customBlockedUAs: Array.isArray(input.customBlockedUAs)
      ? normalizeCustomBlockedUAs(input.customBlockedUAs)
      : current.customBlockedUAs,
    updatedAt: new Date().toISOString(),
  }

  await kv.put(SECURITY_SETTINGS_KEY, JSON.stringify(next))
  return next
}
