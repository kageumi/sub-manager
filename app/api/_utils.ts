import { NextResponse } from "next/server"

import { KvStorageError } from "@/lib/kv"

export const MAX_SUBSCRIPTION_BODY_BYTES = 5 * 1024 * 1024 // 5 MiB
export const MAX_SMALL_BODY_BYTES = 64 * 1024 // 64 KiB

export type ParsedJsonBodyResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; response: NextResponse }

export async function parseJsonBody(
  request: Request,
  options?: { maxBytes?: number; allowEmpty?: boolean }
): Promise<ParsedJsonBodyResult> {
  const maxBytes = options?.maxBytes ?? MAX_SUBSCRIPTION_BODY_BYTES
  const allowEmpty = options?.allowEmpty ?? false

  const contentLengthHeader = request.headers.get("content-length")
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader)
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "请求体体积超出限制" },
          { status: 413 }
        ),
      }
    }
  }

  let raw: string
  try {
    raw = await request.text()
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体 JSON 格式无效" },
        { status: 400 }
      ),
    }
  }

  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体体积超出限制" },
        { status: 413 }
      ),
    }
  }

  if (raw.trim() === "") {
    if (allowEmpty) {
      return { ok: true, data: {} }
    }
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体 JSON 格式无效" },
        { status: 400 }
      ),
    }
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "请求体 JSON 格式无效" },
          { status: 400 }
        ),
      }
    }
    return { ok: true, data: parsed as Record<string, unknown> }
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体 JSON 格式无效" },
        { status: 400 }
      ),
    }
  }
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof KvStorageError) {
    return NextResponse.json({ error: err.message }, { status: err.status })
  }
  const message = err instanceof Error ? err.message : "服务器内部错误"
  return NextResponse.json({ error: message }, { status: 500 })
}
