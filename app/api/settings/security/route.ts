import { NextResponse } from "next/server"

import {
  getSecuritySettings,
  KvStorageError,
  updateSecuritySettings,
} from "@/lib/kv"

export const dynamic = "force-dynamic"

function handleError(err: unknown) {
  if (err instanceof KvStorageError) {
    return NextResponse.json({ error: err.message }, { status: err.status })
  }
  const message = err instanceof Error ? err.message : "服务器内部错误"
  return NextResponse.json({ error: message }, { status: 500 })
}

export async function GET(request: Request) {
  try {
    const settings = await getSecuritySettings()
    const detectedCountry = request.headers.get("cf-ipcountry")
    return NextResponse.json({ settings, detectedCountry })
  } catch (err) {
    return handleError(err)
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>

    if (
      body.geoMode !== undefined &&
      body.geoMode !== "disabled" &&
      body.geoMode !== "allowlist" &&
      body.geoMode !== "blocklist"
    ) {
      return NextResponse.json({ error: "无效的地区限制模式" }, { status: 400 })
    }

    const settings = await updateSecuritySettings({
      geoMode: body.geoMode,
      geoCountries: Array.isArray(body.geoCountries)
        ? body.geoCountries.filter((c): c is string => typeof c === "string")
        : undefined,
      blockTor: typeof body.blockTor === "boolean" ? body.blockTor : undefined,
      allowUnknownCountry:
        typeof body.allowUnknownCountry === "boolean"
          ? body.allowUnknownCountry
          : undefined,
      blockBots:
        typeof body.blockBots === "boolean" ? body.blockBots : undefined,
      blockEmptyUserAgent:
        typeof body.blockEmptyUserAgent === "boolean"
          ? body.blockEmptyUserAgent
          : undefined,
      customBlockedUAs: Array.isArray(body.customBlockedUAs)
        ? body.customBlockedUAs.filter((u): u is string => typeof u === "string")
        : undefined,
    })

    return NextResponse.json({ settings })
  } catch (err) {
    return handleError(err)
  }
}
