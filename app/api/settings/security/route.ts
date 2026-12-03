import { NextResponse } from "next/server"

import {
  handleApiError,
  MAX_SMALL_BODY_BYTES,
  parseJsonBody,
} from "@/app/api/_utils"
import { getSecuritySettings, updateSecuritySettings } from "@/lib/kv"
import { isGeoRestrictionMode } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const settings = await getSecuritySettings()
    const detectedCountry = request.headers.get("cf-ipcountry")
    return NextResponse.json({ settings, detectedCountry })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PUT(request: Request) {
  try {
    const parsed = await parseJsonBody(request, {
      maxBytes: MAX_SMALL_BODY_BYTES,
    })
    if (!parsed.ok) return parsed.response
    const body = parsed.data

    if (body.geoMode !== undefined && !isGeoRestrictionMode(body.geoMode)) {
      return NextResponse.json({ error: "无效的地区限制模式" }, { status: 400 })
    }

    const settings = await updateSecuritySettings({
      geoMode: isGeoRestrictionMode(body.geoMode) ? body.geoMode : undefined,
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
    return handleApiError(err)
  }
}
