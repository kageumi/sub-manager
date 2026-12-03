import { describe, expect, test } from "bun:test"

import { parseJsonBody } from "@/app/api/_utils"
import { toSummary } from "@/lib/kv"
import {
  isGeoRestrictionMode,
  isProxyCore,
  type SubscriptionMeta,
} from "@/lib/types"

describe("shared type guards", () => {
  test("validates ProxyCore values", () => {
    expect(isProxyCore("singbox")).toBe(true)
    expect(isProxyCore("mihomo")).toBe(true)
    expect(isProxyCore("v2ray")).toBe(true)
    expect(isProxyCore("custom")).toBe(true)
    expect(isProxyCore("clash")).toBe(false)
    expect(isProxyCore(null)).toBe(false)
    expect(isProxyCore(undefined)).toBe(false)
  })

  test("validates GeoRestrictionMode values", () => {
    expect(isGeoRestrictionMode("disabled")).toBe(true)
    expect(isGeoRestrictionMode("allowlist")).toBe(true)
    expect(isGeoRestrictionMode("blocklist")).toBe(true)
    expect(isGeoRestrictionMode("allow")).toBe(false)
    expect(isGeoRestrictionMode(123)).toBe(false)
  })
})

describe("KV summary metadata guard", () => {
  test("keeps serialized KV metadata under 1024 bytes even with extreme inputs", () => {
    const meta: SubscriptionMeta = {
      id: "00000000-0000-0000-0000-000000000000",
      name: "超长中文订阅名称测试".repeat(20),
      description: "desc",
      core: "singbox",
      token: "t".repeat(128),
      enabled: true,
      tags: ["标签一超长名称测试".repeat(5), "标签二超长名称测试".repeat(5), "标签三", "标签四", "标签五"],
      stats: {
        valid: true,
        detectedCore: "singbox",
        nodeCount: 120,
        groupCount: 10,
        ruleCount: 500,
        ruleSetCount: 8,
        inboundCount: 2,
        protocols: {
          ["very-long-custom-protocol-name-1".repeat(3)]: 50,
          ["very-long-custom-protocol-name-2".repeat(3)]: 40,
          ["very-long-custom-protocol-name-3".repeat(3)]: 20,
          ["very-long-custom-protocol-name-4".repeat(3)]: 10,
        },
        issues: [],
      },
      sizeBytes: 123456,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }

    const summary = toSummary(meta)
    const bytes = new TextEncoder().encode(JSON.stringify(summary)).byteLength
    expect(bytes).toBeLessThanOrEqual(1024)
  })
})

describe("API JSON body parser", () => {
  test("returns 400 on malformed JSON and non-object payloads", async () => {
    const badJsonReq = new Request("http://localhost/api/subscriptions", {
      method: "POST",
      body: "{ invalid json",
    })
    const badRes = await parseJsonBody(badJsonReq)
    expect(badRes.ok).toBe(false)
    if (!badRes.ok) {
      expect(badRes.response.status).toBe(400)
      expect(await badRes.response.json()).toEqual({ error: "请求体 JSON 格式无效" })
    }

    const arrayReq = new Request("http://localhost/api/subscriptions", {
      method: "POST",
      body: "[1, 2, 3]",
    })
    const arrayRes = await parseJsonBody(arrayReq)
    expect(arrayRes.ok).toBe(false)
    if (!arrayRes.ok) {
      expect(arrayRes.response.status).toBe(400)
    }
  })

  test("handles allowEmpty and maxBytes bounds", async () => {
    const emptyReq = new Request("http://localhost/api/subscriptions/1/token", {
      method: "PUT",
      body: "",
    })
    const allowedEmpty = await parseJsonBody(emptyReq, { allowEmpty: true })
    expect(allowedEmpty).toEqual({ ok: true, data: {} })

    const emptyDisallowedReq = new Request("http://localhost/api/subscriptions", {
      method: "POST",
      body: "   ",
    })
    const disallowed = await parseJsonBody(emptyDisallowedReq)
    expect(disallowed.ok).toBe(false)
    if (!disallowed.ok) {
      expect(disallowed.response.status).toBe(400)
    }

    const hugeReq = new Request("http://localhost/api/settings/security", {
      method: "PUT",
      body: JSON.stringify({ data: "x".repeat(200) }),
    })
    const tooLarge = await parseJsonBody(hugeReq, { maxBytes: 100 })
    expect(tooLarge.ok).toBe(false)
    if (!tooLarge.ok) {
      expect(tooLarge.response.status).toBe(413)
    }
  })
})
