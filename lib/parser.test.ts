import { describe, expect, test } from "bun:test"

import {
  analyzeConfig,
  decodeUtf8Base64,
  detectClientFromContent,
  encodeUtf8Base64,
  formatConfigText,
} from "@/lib/parser"

describe("multi-client parser", () => {
  test("analyzes sing-box JSON config and counts nodes/protocols/warnings", () => {
    const config = JSON.stringify({
      inbounds: [{ type: "mixed", tag: "mixed-in" }],
      outbounds: [
        { type: "selector", tag: "proxy", outbounds: ["hk-1", "missing-node"] },
        { type: "vless", tag: "hk-1", server: "1.1.1.1", server_port: 443 },
        { type: "hysteria2", tag: "us-1", server: "2.2.2.2", server_port: 443 },
        { type: "direct", tag: "direct" },
        { type: "block", tag: "block" },
      ],
      route: {
        rules: [{ protocol: "dns", action: "hijack-dns" }],
        rule_set: [{ tag: "geosite-cn", type: "remote" }],
      },
    })

    const stats = analyzeConfig(config, "singbox")
    expect(stats.valid).toBe(true)
    expect(stats.detectedCore).toBe("singbox")
    expect(stats.nodeCount).toBe(2)
    expect(stats.groupCount).toBe(1)
    expect(stats.ruleCount).toBe(1)
    expect(stats.ruleSetCount).toBe(1)
    expect(stats.inboundCount).toBe(1)
    expect(stats.protocols).toEqual({ vless: 1, hysteria2: 1 })
    expect(stats.issues.some((i) => i.message.includes("missing-node"))).toBe(true)
  })

  test("analyzes mihomo YAML config and handles provider groups", () => {
    const yaml = `
mixed-port: 7890
proxies:
  - name: "HK-01"
    type: vless
    server: 1.1.1.1
    port: 443
  - name: "JP-01"
    type: trojan
    server: 2.2.2.2
    port: 443
proxy-groups:
  - name: "PROXY"
    type: select
    proxies:
      - HK-01
      - JP-01
      - DIRECT
  - name: "PROVIDER-GROUP"
    type: url-test
    use:
      - airport
    proxies:
      - NON_EXISTENT_IGNORED
  - name: "BROKEN-GROUP"
    type: select
    proxies:
      - GHOST_NODE
proxy-providers:
  airport:
    type: http
rules:
  - MATCH,PROXY
`
    const stats = analyzeConfig(yaml, "mihomo")
    expect(stats.valid).toBe(true)
    expect(stats.detectedCore).toBe("mihomo")
    expect(stats.nodeCount).toBe(2)
    expect(stats.groupCount).toBe(3)
    expect(stats.ruleCount).toBe(1)
    expect(stats.ruleSetCount).toBe(1)
    expect(stats.protocols).toEqual({ vless: 1, trojan: 1 })
    expect(stats.issues.some((i) => i.message.includes("GHOST_NODE"))).toBe(true)
    expect(stats.issues.some((i) => i.message.includes("NON_EXISTENT_IGNORED"))).toBe(false)
  })

  test("analyzes v2ray plain URI lines and Base64-encoded subscriptions", () => {
    const vmessPayload = encodeUtf8Base64(JSON.stringify({ ps: "香港-01", add: "1.1.1.1", port: 443 }))
    const plain = [
      "# comment line",
      `vmess://${vmessPayload}`,
      "vless://uuid@2.2.2.2:443?security=tls#%E6%97%A5%E6%9C%AC-01",
      "hy2://pass@3.3.3.3:443#US-HY2",
      "not-a-valid-uri",
    ].join("\n")

    const plainStats = analyzeConfig(plain, "v2ray")
    expect(plainStats.valid).toBe(true)
    expect(plainStats.isBase64Encoded).toBe(false)
    expect(plainStats.nodeCount).toBe(3)
    expect(plainStats.protocols).toEqual({ vmess: 1, vless: 1, hysteria2: 1 })
    expect(plainStats.issues.some((i) => i.line === 5)).toBe(true)

    const encoded = encodeUtf8Base64(
      [
        "vless://uuid@2.2.2.2:443#NodeA",
        "trojan://pass@3.3.3.3:443#NodeB",
      ].join("\n")
    )
    const b64Stats = analyzeConfig(encoded, "v2ray")
    expect(b64Stats.valid).toBe(true)
    expect(b64Stats.isBase64Encoded).toBe(true)
    expect(b64Stats.nodeCount).toBe(2)
    expect(b64Stats.protocols).toEqual({ vless: 1, trojan: 1 })

    const decoded = formatConfigText(encoded, "v2ray")
    expect(decoded.ok).toBe(true)
    if (decoded.ok) {
      expect(decoded.formatted).toContain("vless://uuid@2.2.2.2:443#NodeA")
    }
  })

  test("analyzes custom client text and auto-detects client types", () => {
    const surgeConf = "[Proxy]\nHK = ss, 1.1.1.1, 443\n[Rule]\nFINAL,DIRECT\n"
    const customStats = analyzeConfig(surgeConf, "custom")
    expect(customStats.valid).toBe(true)
    expect(customStats.ruleCount).toBe(4)

    expect(detectClientFromContent('{"outbounds":[]}')).toBe("singbox")
    expect(detectClientFromContent("proxies:\n  - name: a")).toBe("mihomo")
    expect(detectClientFromContent("vless://uuid@1.1.1.1:443#HK")).toBe("v2ray")
    expect(detectClientFromContent(surgeConf, "surge.conf")).toBe("custom")
  })

  test("reports line and column on invalid sing-box JSON and mihomo YAML", () => {
    const badJson = '{\n  "outbounds": [\n    { "type" "vless" }\n  ]\n}'
    const jsonStats = analyzeConfig(badJson, "singbox")
    expect(jsonStats.valid).toBe(false)
    expect(jsonStats.issues[0].severity).toBe("error")

    const badYaml = "proxies:\n  - name: test\n    port: [1, 2\n"
    const yamlStats = analyzeConfig(badYaml, "mihomo")
    expect(yamlStats.valid).toBe(false)
    expect(yamlStats.issues[0].severity).toBe("error")
    expect(yamlStats.issues[0].line).toBeDefined()
  })

  test("preserves quotes on client-sensitive mihomo YAML strings and comments", () => {
    const mihomoYaml = [
      "# keep comment",
      "mode: rule",
      "dns:",
      "  enable: true",
      "  fake-ip-filter:",
      '    - "+.lan"',
      '    - "+.local"',
      "    - +.example.com",
      "    - *.lan",
      "proxies:",
      "  - name: 🇯🇵 JP",
      "    type: vless",
      "    server: 18.183.172.153",
      "    port: 443",
      '    short-id: "012345"',
      '    country: "NO"',
      "rules:",
      "  - MATCH,🇯🇵 JP",
    ].join("\n")

    const result = formatConfigText(mihomoYaml, "mihomo")
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.formatted).toContain("# keep comment")
      expect(result.formatted).toContain('"+.lan"')
      expect(result.formatted).toContain('"+.local"')
      expect(result.formatted).toContain('"+.example.com"')
      expect(result.formatted).toContain('"*.lan"')
      expect(result.formatted).toContain('"012345"')
      expect(result.formatted).toContain('"NO"')
      const recheck = analyzeConfig(result.formatted, "mihomo")
      expect(recheck.valid).toBe(true)
      expect(recheck.nodeCount).toBe(1)
    }
  })

  test("preserves sing-box JSONC comments, string literals, and strips trailing commas", () => {
    const jsonc = [
      "{",
      '  // 顶部注释',
      '  "outbounds": [',
      '    {"type": "vless", "tag": "hk-1", "server": "https://example.com/path",},',
      '    /* 块注释 */',
      '    {"type": "direct", "tag": "direct"}',
      "  ],",
      "}",
    ].join("\n")

    const stats = analyzeConfig(jsonc, "singbox")
    expect(stats.valid).toBe(true)
    expect(stats.nodeCount).toBe(1)
    expect(stats.protocols).toEqual({ vless: 1 })

    const formatted = formatConfigText(jsonc, "singbox")
    expect(formatted.ok).toBe(true)
    if (formatted.ok) {
      expect(formatted.formatted).toContain("// 顶部注释")
      expect(formatted.formatted).toContain("/* 块注释 */")
      expect(formatted.formatted).toContain('"https://example.com/path"')
      expect(formatted.formatted).not.toContain(",\n}")
      const recheck = analyzeConfig(formatted.formatted, "singbox")
      expect(recheck.valid).toBe(true)
    }
  })

  test("preserves v2ray URIs verbatim, strips BOM, and keeps section comments", () => {
    const raw =
      "\uFEFF# 香港节点\r\n" +
      "  vless://uuid@1.1.1.1:443?security=reality&sni=example.com#HK-01  \r\n\r\n\r\n" +
      "# 美国节点\r\n" +
      "hy2://pass@2.2.2.2:443?insecure=1#US-01\r\n"

    const formatted = formatConfigText(raw, "v2ray")
    expect(formatted.ok).toBe(true)
    if (formatted.ok) {
      expect(formatted.formatted.charCodeAt(0)).not.toBe(0xfeff)
      expect(formatted.formatted).toBe(
        "# 香港节点\n" +
          "vless://uuid@1.1.1.1:443?security=reality&sni=example.com#HK-01\n\n" +
          "# 美国节点\n" +
          "hy2://pass@2.2.2.2:443?insecure=1#US-01\n"
      )
    }
  })

  test("handles BOM-prefixed YAML and JSONC with leading top-of-file comments", () => {
    const bomYaml = "\uFEFFsocks-port: 7891\nproxies:\n  - name: HK\n    type: vless\n"
    expect(detectClientFromContent(bomYaml)).toBe("mihomo")
    const yamlStats = analyzeConfig(bomYaml, "mihomo")
    expect(yamlStats.valid).toBe(true)
    expect(yamlStats.nodeCount).toBe(1)
    expect(yamlStats.inboundCount).toBe(1)
    const formattedYaml = formatConfigText(bomYaml, "mihomo")
    expect(formattedYaml.ok).toBe(true)

    const leadingCommentJsonc = [
      "// sing-box config header",
      "{",
      '  "outbounds": [',
      '    {"type": "vless", "tag": "hk-1"},',
      "  ],",
      "}",
    ].join("\n")
    expect(detectClientFromContent(leadingCommentJsonc)).toBe("singbox")
    const jsoncStats = analyzeConfig(leadingCommentJsonc, "singbox")
    expect(jsoncStats.valid).toBe(true)
    expect(jsoncStats.nodeCount).toBe(1)
    const formattedJsonc = formatConfigText(leadingCommentJsonc, "singbox")
    expect(formattedJsonc.ok).toBe(true)
    if (formattedJsonc.ok) {
      expect(formattedJsonc.formatted).toContain("// sing-box config header")
    }
  })

  test("encodes and decodes large UTF-8 Base64 payloads cleanly", () => {
    const largeText = "vless://uuid@example.com:443#香港节点\n".repeat(2500)
    const encoded = encodeUtf8Base64(largeText)
    expect(decodeUtf8Base64(encoded)).toBe(largeText)
  })
})
