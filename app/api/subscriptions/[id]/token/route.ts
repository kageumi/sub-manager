import { NextResponse } from "next/server"

import { KvStorageError, updateSubscriptionToken } from "@/lib/kv"

export const dynamic = "force-dynamic"

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params
    let customToken: string | undefined

    try {
      const body = (await request.json()) as Record<string, unknown>
      if (typeof body.token === "string") {
        customToken = body.token
      }
    } catch {
      // Empty body -> generate a fresh random token
    }

    const updated = await updateSubscriptionToken(id, customToken)
    if (!updated) {
      return NextResponse.json({ error: "订阅不存在" }, { status: 404 })
    }

    return NextResponse.json(updated)
  } catch (err) {
    if (err instanceof KvStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    const message = err instanceof Error ? err.message : "服务器内部错误"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
