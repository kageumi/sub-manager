import { describe, expect, test } from "bun:test"

import {
  DEFAULT_SECURITY_SETTINGS,
  evaluateAccessPolicy,
  isBlockedBotUserAgent,
  normalizeCountryCodes,
} from "@/lib/security"

describe("security policy", () => {
  test("blocks search engines, AI crawlers, preview bots, and scanners while allowing proxy clients", () => {
    expect(isBlockedBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true)
    expect(isBlockedBotUserAgent("Baiduspider+(+http://www.baidu.com/search/spider.htm)")).toBe(true)
    expect(isBlockedBotUserAgent("GPTBot/1.0")).toBe(true)
    expect(isBlockedBotUserAgent("TelegramBot (like TwitterBot)")).toBe(true)
    expect(isBlockedBotUserAgent("Nuclei - Open-source project")).toBe(true)

    expect(isBlockedBotUserAgent("sing-box/1.11.0")).toBe(false)
    expect(isBlockedBotUserAgent("SFI/1.11.0 (sing-box)")).toBe(false)
    expect(isBlockedBotUserAgent("clash-verge/v2.0.0 mihomo")).toBe(false)
    expect(isBlockedBotUserAgent("v2rayN/6.45")).toBe(false)
    expect(isBlockedBotUserAgent("Shadowrocket/2190 CFNetwork/1496")).toBe(false)
  })

  test("enforces geo allowlist, blocklist, Tor T1, and unknown country settings", () => {
    const allowlistSettings = {
      ...DEFAULT_SECURITY_SETTINGS,
      geoMode: "allowlist" as const,
      geoCountries: ["CN", "HK"],
      allowUnknownCountry: false,
    }

    expect(
      evaluateAccessPolicy(
        new Headers({ "user-agent": "sing-box/1.11", "cf-ipcountry": "HK" }),
        allowlistSettings
      )
    ).toEqual({ allowed: true })

    expect(
      evaluateAccessPolicy(
        new Headers({ "user-agent": "sing-box/1.11", "cf-ipcountry": "US" }),
        allowlistSettings
      )
    ).toEqual({ allowed: false, reason: "geo-allowlist" })

    expect(
      evaluateAccessPolicy(
        new Headers({ "user-agent": "sing-box/1.11" }),
        allowlistSettings
      )
    ).toEqual({ allowed: false, reason: "unknown-country" })

    expect(
      evaluateAccessPolicy(
        new Headers({ "user-agent": "sing-box/1.11", "cf-ipcountry": "T1" }),
        DEFAULT_SECURITY_SETTINGS
      )
    ).toEqual({ allowed: false, reason: "tor" })
  })

  test("enforces custom blocked UAs, empty UA, and normalizes country codes", () => {
    expect(normalizeCountryCodes([" cn ", "hk", "CN", "invalid", "XX", "T1"])).toEqual([
      "CN",
      "HK",
    ])

    const strictSettings = {
      ...DEFAULT_SECURITY_SETTINGS,
      blockEmptyUserAgent: true,
      customBlockedUAs: ["curl", "python-requests"],
    }

    expect(evaluateAccessPolicy(new Headers(), strictSettings)).toEqual({
      allowed: false,
      reason: "empty-ua",
    })

    expect(
      evaluateAccessPolicy(
        new Headers({ "user-agent": "curl/8.7.1" }),
        strictSettings
      )
    ).toEqual({
      allowed: false,
      reason: "custom-ua",
    })
  })
})
