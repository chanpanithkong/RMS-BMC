import type { Metadata } from "next"
import localFont from "next/font/local"
import Script from "next/script"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { ThemeProvider } from "@/components/theme-provider"
import { LangRoot } from "@/components/lang-root"
import { DialogHost } from "@/components/rms/dialog-host"
import { APPEARANCE_BOOT } from "@/lib/rms/appearance"
import { cn } from "@/lib/utils"
import "./globals.css"

// Geist and Noto Sans Khmer (SIL Open Font License), kept here so a build needs no internet.
const geist = localFont({
  src: "./fonts/geist-latin.woff2",
  variable: "--font-latin",
  weight: "100 900",
})
const khmer = localFont({
  src: "./fonts/noto-sans-khmer.woff2",
  variable: "--font-khmer",
  weight: "100 900",
})
const fontMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  variable: "--font-mono",
  weight: "100 900",
})

export const metadata: Metadata = {
  title: { default: "Restaurant Management System", template: "%s · RMS" },
  description:
    "Point of sale, kitchen, inventory and back office for restaurants.",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased",
        fontMono.variable,
        geist.variable,
        khmer.variable
      )}
      style={
        {
          "--font-sans": "var(--font-latin), var(--font-khmer), sans-serif",
        } as React.CSSProperties
      }
    >
      <body className="font-sans">
        {/* Saved accent colour and text size, applied before the first paint */}
        <Script id="rms-appearance" strategy="beforeInteractive">
          {APPEARANCE_BOOT}
        </Script>
        <TooltipProvider>
          <ThemeProvider>
            <LangRoot>{children}</LangRoot>
            <DialogHost />
            <Toaster richColors position="top-right" />
          </ThemeProvider>
        </TooltipProvider>
      </body>
    </html>
  )
}
