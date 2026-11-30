"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes"

function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      {...props}
    >
      <SystemThemeSync />
      {children}
    </NextThemesProvider>
  )
}

function SystemThemeSync() {
  const { theme, setTheme } = useTheme()

  React.useEffect(() => {
    if (theme && theme !== "system") {
      setTheme("system")
    }
  }, [theme, setTheme])

  return null
}

export { ThemeProvider }
