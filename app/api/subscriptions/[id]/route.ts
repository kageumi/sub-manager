import { NextResponse } from "next/server"

import {
  handleApiError,
  MAX_SUBSCRIPTION_BODY_BYTES,
  parseJsonBody,
} from "@/app/api/_utils"
import {
  deleteSubscription,
  getSubscription,
  updateSubscription,
} from "@/lib/kv"
import { isProxyCore } from "@/lib/types"

export const dynamic = "force-dynamic"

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
    return handleApiError(err)
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params
    const parsed = await parseJsonBody(request, {
      maxBytes: MAX_SUBSCRIPTION_BODY_BYTES,
    })
    if (!parsed.ok) return parsed.response
    const body = parsed.data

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
    return handleApiError(err)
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
    return handleApiError(err)
  }
}
