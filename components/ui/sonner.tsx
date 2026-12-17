"use client"

import { useTheme } from "@/contexts/ThemeContext"
import { Toaster as Sonner, ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const themeCtx = useTheme()
  const activeTheme = (themeCtx?.effectiveMode === "dark" ? "dark" : "light") as ToasterProps["theme"]

  return (
    <Sonner
      theme={activeTheme}
      className="toaster group"
      position="top-center"
      richColors
      closeButton
      toastOptions={{ style: { fontSize: "14px" } }}
      style={
        {
          "--normal-bg": "var(--popup-bg)",
          "--normal-text": "var(--popup-fg)",
          "--normal-border": "var(--popup-border)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
