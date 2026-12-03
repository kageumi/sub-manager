import { NextResponse } from "next/server"

import {
  handleApiError,
  MAX_SUBSCRIPTION_BODY_BYTES,
  parseJsonBody,
} from "@/app/api/_utils"
import { createSubscription, listSubscriptions } from "@/lib/kv"
import { isProxyCore } from "@/lib/types"

export const dynamic = "force-dynamic"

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
    return handleApiError(err)
  }
}

export async function POST(request: Request) {
  try {
    const parsed = await parseJsonBody(request, {
      maxBytes: MAX_SUBSCRIPTION_BODY_BYTES,
    })
    if (!parsed.ok) return parsed.response
    const body = parsed.data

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
    return handleApiError(err)
  }
}
