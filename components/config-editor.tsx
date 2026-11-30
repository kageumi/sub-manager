"use client"

import { useMemo } from "react"
import { useTheme } from "next-themes"
import CodeMirror from "@uiw/react-codemirror"
import { json } from "@codemirror/lang-json"
import { yaml } from "@codemirror/lang-yaml"
import { linter, type Diagnostic } from "@codemirror/lint"
import { oneDark } from "@codemirror/theme-one-dark"
import { EditorView } from "@codemirror/view"

import { analyzeConfig, parseConfigText } from "@/lib/parser"
import type { ProxyCore } from "@/lib/types"

interface ConfigEditorProps {
  value: string
  core: ProxyCore
  onChange: (value: string) => void
}

export function ConfigEditor({ value, core, onChange }: ConfigEditorProps) {
  const { resolvedTheme } = useTheme()

  const extensions = useMemo(() => {
    const langExts =
      core === "singbox"
        ? [json()]
        : core === "mihomo"
          ? [yaml()]
          : []

    const syntaxLinter = linter((view) => {
      const text = view.state.doc.toString()
      if (!text.trim()) return []

      if (core === "v2ray") {
        const stats = analyzeConfig(text, "v2ray")
        const diagnostics: Diagnostic[] = []
        for (const issue of stats.issues) {
          if (!issue.line) continue
          const lineNum = Math.min(Math.max(1, issue.line), view.state.doc.lines)
          const lineObj = view.state.doc.line(lineNum)
          diagnostics.push({
            from: lineObj.from,
            to: Math.max(lineObj.from, lineObj.to),
            severity: issue.severity,
            message: issue.message,
          })
        }
        return diagnostics
      }

      if (core === "custom") {
        return []
      }

      const result = parseConfigText(text, core)
      if (result.ok) return []

      const lineNum = Math.min(
        Math.max(1, result.error.line ?? 1),
        view.state.doc.lines
      )
      const lineObj = view.state.doc.line(lineNum)
      const colOffset = Math.max(0, (result.error.column ?? 1) - 1)
      const from = Math.min(lineObj.from + colOffset, lineObj.to)
      const to = Math.min(Math.max(from + 1, lineObj.to), view.state.doc.length)

      return [
        {
          from,
          to: to >= from ? to : from,
          severity: "error",
          message: result.error.message,
        },
      ]
    })

    const baseTheme = EditorView.theme({
      "&": {
        fontSize: "13px",
        height: "100%",
      },
      ".cm-scroller": {
        fontFamily: "var(--font-mono), ui-monospace, SFMono-Regular, Menlo, monospace",
        lineHeight: "1.6",
      },
      ".cm-gutters": {
        borderRight: "1px solid var(--border)",
      },
    })

    return [...langExts, syntaxLinter, baseTheme]
  }, [core])

  return (
    <CodeMirror
      value={value}
      height="100%"
      theme={resolvedTheme === "dark" ? oneDark : "light"}
      extensions={extensions}
      onChange={onChange}
      basicSetup={{
        lineNumbers: true,
        foldGutter: true,
        highlightActiveLine: true,
        bracketMatching: true,
        closeBrackets: true,
        autocompletion: true,
        indentOnInput: true,
      }}
      className="h-full overflow-hidden rounded-2xl border bg-background"
    />
  )
}
