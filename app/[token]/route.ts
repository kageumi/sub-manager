import {
  getSecuritySettings,
  getSubscription,
  getSubscriptionMeta,
  resolveSubscriptionIdByToken,
} from "@/lib/kv"
import { decodeV2rayContent, encodeUtf8Base64, stripBom } from "@/lib/parser"
import { evaluateAccessPolicy, ROBOTS_TAG_HEADER } from "@/lib/security"
import { validateToken } from "@/lib/token"
import type { ProxyCore, SubscriptionDetail, SubscriptionMeta } from "@/lib/types"

export const dynamic = "force-dynamic"

function stealthNotFound(isHead = false): Response {
  return new Response(isHead ? null : "Not Found", {
    status: 404,
    headers: {
      "X-Robots-Tag": ROBOTS_TAG_HEADER,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  })
}

function getKnownContentFormat(
  core: ProxyCore
): { contentType: string; ext: string } | null {
  if (core === "singbox") {
    return { contentType: "application/json; charset=utf-8", ext: "json" }
  }
  if (core === "mihomo") {
    return { contentType: "text/yaml; charset=utf-8", ext: "yaml" }
  }
  if (core === "v2ray") {
    return { contentType: "text/plain; charset=utf-8", ext: "txt" }
  }
  return null
}

function resolveResponsePayload(
  sub: SubscriptionDetail,
  rawMode: boolean
): {
  body: string
  contentType: string
  ext: string
} {
  if (sub.core === "singbox") {
    return {
      body: sub.content,
      contentType: "application/json; charset=utf-8",
      ext: "json",
    }
  }

  if (sub.core === "mihomo") {
    return {
      body: sub.content,
      contentType: "text/yaml; charset=utf-8",
      ext: "yaml",
    }
  }

  if (sub.core === "v2ray") {
    const { text, wasBase64 } = decodeV2rayContent(sub.content)
    const cleanLines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .join("\n")

    if (rawMode) {
      return {
        body: cleanLines ? `${cleanLines}\n` : "",
        contentType: "text/plain; charset=utf-8",
        ext: "txt",
      }
    }

    const encoded = wasBase64
      ? stripBom(sub.content).trim()
      : encodeUtf8Base64(cleanLines)

    return {
      body: encoded,
      contentType: "text/plain; charset=utf-8",
      ext: "txt",
    }
  }

  // custom / generic client
  const trimmed = sub.content.trimStart()
  if (trimmed.startsWith("{")) {
    return {
      body: sub.content,
      contentType: "application/json; charset=utf-8",
      ext: "json",
    }
  }

  return {
    body: sub.content,
    contentType: "text/plain; charset=utf-8",
    ext: "txt",
  }
}

function buildSubscriptionHeaders(
  sub: Pick<SubscriptionMeta, "name" | "token" | "core">,
  contentType: string,
  ext: string,
  forceDownload: boolean
): Headers {
  const headers = new Headers()

  const asciiSafeName =
    sub.name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") ||
    sub.token
  const filename = `${asciiSafeName}.${ext}`
  const encodedFilename = encodeURIComponent(`${sub.name}.${ext}`)

  headers.set("Content-Type", contentType)
  headers.set(
    "Content-Disposition",
    `${forceDownload ? "attachment" : "inline"}; filename="${filename}"; filename*=UTF-8''${encodedFilename}`
  )
  headers.set("profile-title", `base64:${encodeUtf8Base64(sub.name)}`)
  headers.set("profile-update-interval", "24")
  headers.set("Cache-Control", "no-store, no-cache, must-revalidate")
  headers.set("X-Robots-Tag", ROBOTS_TAG_HEADER)
  headers.set("X-Sub-Core", sub.core)

  return headers
}

async function handleSubscriptionRequest(
  request: Request,
  context: { params: Promise<{ token: string }> },
  isHead: boolean
): Promise<Response> {
  const { token } = await context.params
  const validation = validateToken(token)
  if (!validation.ok) {
    return stealthNotFound(isHead)
  }

  // Run security settings and token->id lookup in parallel to save a KV round-trip.
  // Blocked requests always return identical 404 before reading subscription data.
  const [security, subId] = await Promise.all([
    getSecuritySettings(),
    resolveSubscriptionIdByToken(validation.token),
  ])

  const access = evaluateAccessPolicy(request.headers, security)
  if (!access.allowed || !subId) {
    return stealthNotFound(isHead)
  }

  const url = new URL(request.url)
  const forceDownload = url.searchParams.get("download") === "1"

  if (isHead) {
    const meta = await getSubscriptionMeta(subId)
    if (!meta || !meta.enabled) {
      return stealthNotFound(true)
    }

    const knownFormat = getKnownContentFormat(meta.core)
    if (knownFormat) {
      return new Response(null, {
        status: 200,
        headers: buildSubscriptionHeaders(
          meta,
          knownFormat.contentType,
          knownFormat.ext,
          forceDownload
        ),
      })
    }

    const full = await getSubscription(subId)
    if (!full || !full.enabled) {
      return stealthNotFound(true)
    }
    const { contentType, ext } = resolveResponsePayload(full, false)
    return new Response(null, {
      status: 200,
      headers: buildSubscriptionHeaders(full, contentType, ext, forceDownload),
    })
  }

  const sub = await getSubscription(subId)
  if (!sub || !sub.enabled) {
    return stealthNotFound(false)
  }

  const rawMode = url.searchParams.get("raw") === "1"
  const { body, contentType, ext } = resolveResponsePayload(sub, rawMode)

  return new Response(body, {
    status: 200,
    headers: buildSubscriptionHeaders(sub, contentType, ext, forceDownload),
  })
}

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  return handleSubscriptionRequest(request, context, false)
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  return handleSubscriptionRequest(request, context, true)
}
