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
    for (let i = 0; i < 200; i += 1) {
      const token = generateRandomToken(24)
      expect(token.length).toBeGreaterThanOrEqual(20)
      expect(validateToken(token)).toEqual({ ok: true, token })
    }

    const shortToken = generateRandomToken(1)
    expect(validateToken(shortToken)).toEqual({ ok: true, token: shortToken })
  })

  test("enforces min and max length boundaries", () => {
    expect(validateToken("ab")).toEqual({ ok: true, token: "ab" })
    const maxLen = "a" + "b".repeat(127)
    expect(validateToken(maxLen)).toEqual({ ok: true, token: maxLen })
    expect(validateToken(maxLen + "c").ok).toBe(false)
  })
})
