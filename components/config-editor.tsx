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
  const isDark = resolvedTheme === "dark"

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

    const baseTheme = EditorView.theme(
      {
        "&": {
          fontSize: "13px",
          height: "100%",
          backgroundColor: "var(--card)",
          color: "var(--card-foreground)",
        },
        "&.cm-focused": {
          outline: "none",
        },
        ".cm-content": {
          padding: "12px 0",
          caretColor: "var(--foreground)",
        },
        ".cm-scroller": {
          fontFamily:
            "var(--font-mono), ui-monospace, SFMono-Regular, Menlo, monospace",
          lineHeight: "1.6",
          scrollbarWidth: "thin",
          scrollbarColor: "var(--border) transparent",
        },
        ".cm-scroller::-webkit-scrollbar": {
          width: "8px",
          height: "8px",
        },
        ".cm-scroller::-webkit-scrollbar-track": {
          background: "transparent",
        },
        ".cm-scroller::-webkit-scrollbar-thumb": {
          backgroundColor: "var(--border)",
          borderRadius: "9999px",
          border: "2px solid transparent",
          backgroundClip: "content-box",
        },
        ".cm-scroller::-webkit-scrollbar-thumb:hover": {
          backgroundColor: "var(--muted-foreground)",
        },
        ".cm-gutters": {
          backgroundColor: "var(--card)",
          color: "var(--muted-foreground)",
          borderRight: "1px solid var(--border)",
          paddingRight: "4px",
        },
        ".cm-lineNumbers .cm-gutterElement": {
          padding: "0 8px 0 12px",
          minWidth: "36px",
        },
        ".cm-foldGutter .cm-gutterElement": {
          color: "var(--muted-foreground)",
          padding: "0 4px",
        },
        ".cm-activeLine": {
          backgroundColor:
            "color-mix(in oklch, var(--muted) 55%, transparent)",
        },
        ".cm-activeLineGutter": {
          backgroundColor:
            "color-mix(in oklch, var(--muted) 55%, transparent)",
          color: "var(--foreground)",
        },
        ".cm-cursor, .cm-dropCursor": {
          borderLeftColor: "var(--foreground)",
        },
        "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
          {
            backgroundColor:
              "color-mix(in oklch, var(--foreground) 14%, transparent)",
          },
        ".cm-searchMatch": {
          backgroundColor:
            "color-mix(in oklch, var(--foreground) 16%, transparent)",
          borderRadius: "3px",
        },
        ".cm-tooltip": {
          backgroundColor: "var(--popover)",
          color: "var(--popover-foreground)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-xl)",
          boxShadow: "0 10px 30px -10px rgb(0 0 0 / 0.2)",
          overflow: "hidden",
        },
        ".cm-tooltip-lint": {
          padding: "4px 0",
        },
        ".cm-diagnostic": {
          padding: "4px 10px",
          fontSize: "12px",
          fontFamily: "var(--font-mono), ui-monospace, monospace",
        },
        ".cm-diagnostic-error": {
          borderLeft: "3px solid var(--destructive)",
        },
        ".cm-diagnostic-warning": {
          borderLeft: "3px solid var(--muted-foreground)",
        },
        ".cm-panels": {
          backgroundColor: "var(--card)",
          color: "var(--card-foreground)",
          borderColor: "var(--border)",
        },
      },
      { dark: isDark }
    )

    return [...langExts, syntaxLinter, baseTheme]
  }, [core, isDark])

  return (
    <CodeMirror
      value={value}
      height="100%"
      theme={isDark ? oneDark : "light"}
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
      className="h-full overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 transition-shadow focus-within:ring-[3px] focus-within:ring-ring/50"
    />
  )
}
