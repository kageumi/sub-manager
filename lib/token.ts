export const RESERVED_TOKENS = new Set([
  "admin",
  "api",
  "_next",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
  "cdn-cgi",
  "manifest.json",
  "sw.js",
  "subs",
  "login",
  "auth",
])

const TOKEN_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,127}$/

export type TokenValidationResult =
  | { ok: true; token: string }
  | { ok: false; error: string }

/**
 * Validate and normalize a user-supplied or generated root subscription token.
 */
export function validateToken(raw: string): TokenValidationResult {
  const token = raw.trim()

  if (!token) {
    return { ok: false, error: "Token 不能为空" }
  }

  if (token.length < 2 || token.length > 128) {
    return { ok: false, error: "Token 长度需在 2 到 128 个字符之间" }
  }

  if (!TOKEN_PATTERN.test(token)) {
    return {
      ok: false,
      error: "Token 仅支持字母、数字、点(.)、下划线(_)和连字符(-)，且需以字母或数字开头",
    }
  }

  if (RESERVED_TOKENS.has(token.toLowerCase())) {
    return { ok: false, error: `"${token}" 为系统保留路径，请使用其他 Token` }
  }

  return { ok: true, token }
}

/**
 * Generate a URL-safe random token using Web Crypto.
 */
export function generateRandomToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)

  let binary = ""
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}
