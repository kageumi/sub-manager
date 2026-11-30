import { NextResponse } from "next/server"

import { createSubscription, KvStorageError, listSubscriptions } from "@/lib/kv"
import type { ProxyCore } from "@/lib/types"

export const dynamic = "force-dynamic"

function isProxyCore(value: unknown): value is ProxyCore {
  return (
    value === "singbox" ||
    value === "mihomo" ||
    value === "v2ray" ||
    value === "custom"
  )
}

function handleError(err: unknown) {
  if (err instanceof KvStorageError) {
    return NextResponse.json({ error: err.message }, { status: err.status })
  }
  const message = err instanceof Error ? err.message : "服务器内部错误"
  return NextResponse.json({ error: message }, { status: 500 })
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const core = url.searchParams.get("core")
    const q = url.searchParams.get("q")?.trim().toLowerCase()

    let items = await listSubscriptions()

    if (isProxyCore(core)) {
      items = items.filter((item) => item.core === core)
    }
    if (q) {
      items = items.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.token.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q))
      )
    }

    return NextResponse.json({ items })
  } catch (err) {
    return handleError(err)
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>

    if (typeof body.name !== "string" || !body.name.trim()) {
      return NextResponse.json({ error: "订阅名称不能为空" }, { status: 400 })
    }
    if (!isProxyCore(body.core)) {
      return NextResponse.json(
        { error: "客户端类型必须为 singbox、mihomo、v2ray 或 custom" },
        { status: 400 }
      )
    }

    const created = await createSubscription({
      name: body.name,
      core: body.core,
      content: typeof body.content === "string" ? body.content : undefined,
      token: typeof body.token === "string" ? body.token : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      tags: Array.isArray(body.tags)
        ? body.tags.filter((t): t is string => typeof t === "string")
        : undefined,
      enabled: typeof body.enabled === "boolean" ? body.enabled : true,
    })

    return NextResponse.json(created, { status: 201 })
  } catch (err) {
    return handleError(err)
  }
}
