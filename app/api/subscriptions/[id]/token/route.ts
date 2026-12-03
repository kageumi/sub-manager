import { NextResponse } from "next/server"

import {
  handleApiError,
  MAX_SMALL_BODY_BYTES,
  parseJsonBody,
} from "@/app/api/_utils"
import { updateSubscriptionToken } from "@/lib/kv"

export const dynamic = "force-dynamic"

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params
    const parsed = await parseJsonBody(request, {
      maxBytes: MAX_SMALL_BODY_BYTES,
      allowEmpty: true,
    })
    if (!parsed.ok) return parsed.response

    const customToken =
      typeof parsed.data.token === "string" ? parsed.data.token : undefined

    const updated = await updateSubscriptionToken(id, customToken)
    if (!updated) {
      return NextResponse.json({ error: "订阅不存在" }, { status: 404 })
    }

    return NextResponse.json(updated)
  } catch (err) {
    return handleApiError(err)
  }
}
