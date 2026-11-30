import { getSecuritySettings, resolveSubscriptionByToken } from "@/lib/kv"
import {
  decodeV2rayContent,
  encodeUtf8Base64,
  isLikelyBase64V2ray,
  stripBom,
} from "@/lib/parser"
import { evaluateAccessPolicy, ROBOTS_TAG_HEADER } from "@/lib/security"
import { validateToken } from "@/lib/token"
import type { SubscriptionDetail } from "@/lib/types"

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

    const rawText = stripBom(sub.content).trim()
    const encoded =
      wasBase64 && isLikelyBase64V2ray(rawText)
        ? rawText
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
  sub: SubscriptionDetail,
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

  const security = await getSecuritySettings()
  const access = evaluateAccessPolicy(request.headers, security)
  if (!access.allowed) {
    return stealthNotFound(isHead)
  }

  const sub = await resolveSubscriptionByToken(validation.token)
  if (!sub) {
    return stealthNotFound(isHead)
  }

  const url = new URL(request.url)
  const forceDownload = url.searchParams.get("download") === "1"
  const rawMode = url.searchParams.get("raw") === "1"
  const { body, contentType, ext } = resolveResponsePayload(sub, rawMode)

  return new Response(isHead ? null : body, {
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
