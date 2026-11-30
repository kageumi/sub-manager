import { describe, expect, test } from "bun:test"

import { generateRandomToken, validateToken } from "@/lib/token"

describe("token validation", () => {
  test("accepts valid custom root tokens", () => {
    expect(validateToken("singbox.json")).toEqual({ ok: true, token: "singbox.json" })
    expect(validateToken("mihomo-home_2026.yaml")).toEqual({
      ok: true,
      token: "mihomo-home_2026.yaml",
    })
    expect(validateToken("  mySub01  ")).toEqual({ ok: true, token: "mySub01" })
  })

  test("rejects reserved paths and invalid formats", () => {
    expect(validateToken("admin").ok).toBe(false)
    expect(validateToken("API").ok).toBe(false)
    expect(validateToken("_next").ok).toBe(false)
    expect(validateToken("a").ok).toBe(false)
    expect(validateToken(".hidden").ok).toBe(false)
    expect(validateToken("bad/path").ok).toBe(false)
    expect(validateToken("has space").ok).toBe(false)
  })

  test("generates URL-safe random tokens passing validation", () => {
    const token = generateRandomToken(24)
    expect(token.length).toBeGreaterThanOrEqual(20)
    expect(validateToken(token)).toEqual({ ok: true, token })
  })
})
