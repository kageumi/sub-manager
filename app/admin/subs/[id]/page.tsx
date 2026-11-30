import { notFound } from "next/navigation"

import { EditorWorkspace } from "@/components/editor-workspace"
import { getSubscription } from "@/lib/kv"

export const dynamic = "force-dynamic"

export default async function SubscriptionEditorPage(props: {
  params: Promise<{ id: string }>
}) {
  const { id } = await props.params
  const sub = await getSubscription(id)

  if (!sub) {
    notFound()
  }

  return <EditorWorkspace initialSub={sub} />
}
