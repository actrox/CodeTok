import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { assetPath } from "@/lib/paths";
import "./globals.css";

export const metadata: Metadata = {
  title: "CodeTok · 像刷短视频一样刷代码理解题",
  description:
    "一屏一题，读代码、选答案、看解析，再用 FSRS 安排复习。纯静态、本地优先、BYOK，无后端、无登录、无遥测。",
  applicationName: "CodeTok",
  manifest: assetPath("/manifest.webmanifest"),
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "CodeTok",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: assetPath("/icons/icon.svg"), type: "image/svg+xml", sizes: "any" },
      { url: assetPath("/icons/icon-192.png"), sizes: "192x192", type: "image/png" },
      { url: assetPath("/icons/icon-512.png"), sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: assetPath("/icons/apple-icon.png"), sizes: "180x180", type: "image/png" }],
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  themeColor: "#060a10",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
