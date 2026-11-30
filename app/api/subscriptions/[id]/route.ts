import { NextResponse } from "next/server"

import {
  deleteSubscription,
  getSubscription,
  KvStorageError,
  updateSubscription,
} from "@/lib/kv"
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

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params
    const item = await getSubscription(id)
    if (!item) {
      return NextResponse.json({ error: "订阅不存在" }, { status: 404 })
    }
    return NextResponse.json(item)
  } catch (err) {
    return handleError(err)
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params
    const body = (await request.json()) as Record<string, unknown>

    if (body.core !== undefined && !isProxyCore(body.core)) {
      return NextResponse.json(
        { error: "客户端类型必须为 singbox、mihomo、v2ray 或 custom" },
        { status: 400 }
      )
    }

    const updated = await updateSubscription(id, {
      name: typeof body.name === "string" ? body.name : undefined,
      core: isProxyCore(body.core) ? body.core : undefined,
      content: typeof body.content === "string" ? body.content : undefined,
      token: typeof body.token === "string" ? body.token : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      tags: Array.isArray(body.tags)
        ? body.tags.filter((t): t is string => typeof t === "string")
        : undefined,
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
    })

    if (!updated) {
      return NextResponse.json({ error: "订阅不存在" }, { status: 404 })
    }

    return NextResponse.json(updated)
  } catch (err) {
    return handleError(err)
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params
    const removed = await deleteSubscription(id)
    if (!removed) {
      return NextResponse.json({ error: "订阅不存在" }, { status: 404 })
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return handleError(err)
  }
}
