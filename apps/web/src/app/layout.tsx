import type { Metadata, Viewport } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "0xDash — интерактивная OSINT-доска для расследований",
  description: "0xDash — бесконечная OSINT-доска: карточки, связи, 21+ бесплатных проверок, 2D/3D гео-карты, EXIF-анализ и граф расследований.",
  icons: {
    icon: [
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand-mark.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
    other: [{ rel: "mask-icon", url: "/safari-pinned-tab.svg", color: "#e8aa23" }],
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#14161b" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" className="dark">
      <body className="antialiased">
        <Providers>
          <DashboardLayout>{children}</DashboardLayout>
        </Providers>
        <svg width="0" height="0" style={{ position: "absolute", overflow: "hidden" }} aria-hidden="true">
          <filter id="lg-edge-distort" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.018" numOctaves="2" seed="7" result="lg-noise" />
            <feDisplacementMap in="SourceGraphic" in2="lg-noise" scale="26" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      </body>
    </html>
  );
}
