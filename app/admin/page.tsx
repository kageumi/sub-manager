import { headers } from "next/headers"

import { DashboardClient } from "@/components/dashboard-client"
import { getSecuritySettings, listSubscriptions } from "@/lib/kv"
import { DEFAULT_SECURITY_SETTINGS } from "@/lib/security"
import type { SecuritySettings, SubscriptionSummary } from "@/lib/types"

export const dynamic = "force-dynamic"

export default async function AdminDashboardPage() {
  let initialItems: SubscriptionSummary[] = []
  let initialSecurity: SecuritySettings = { ...DEFAULT_SECURITY_SETTINGS }
  let loadError: string | null = null

  try {
    const [items, security] = await Promise.all([
      listSubscriptions(),
      getSecuritySettings(),
    ])
    initialItems = items
    initialSecurity = security
  } catch (err) {
    loadError =
      err instanceof Error ? err.message : "无法读取 Cloudflare KV 数据"
  }

  const reqHeaders = await headers()
  const detectedCountry = reqHeaders.get("cf-ipcountry")

  return (
    <DashboardClient
      initialItems={initialItems}
      initialSecurity={initialSecurity}
      detectedCountry={detectedCountry}
      loadError={loadError}
    />
  )
}
