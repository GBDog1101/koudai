import type { Metadata, Viewport } from "next";
import { Noto_Sans_TC, Noto_Serif_TC } from "next/font/google";
import "./globals.css";

const notoSans = Noto_Sans_TC({
  variable: "--font-noto-sans-tc",
  weight: ["400", "500", "700"],
  preload: false,
  display: "swap",
});

const notoSerif = Noto_Serif_TC({
  variable: "--font-noto-serif-tc",
  weight: ["700"],
  preload: false,
  display: "swap",
});

export const metadata: Metadata = {
  // Link previews need full addresses for their pictures.
  metadataBase: new URL("https://koudai-zeta.vercel.app"),
  title: "Pokodai 口袋",
  // What LINE / Instagram / iMessage show under a pasted link. Pages can override the text;
  // the picture comes from opengraph-image.tsx files.
  openGraph: {
    title: "Pokodai 口袋",
    description: "不看陌生人的星星,看朋友的排名",
    siteName: "Pokodai 口袋",
    type: "website",
    locale: "zh_TW",
  },
  twitter: { card: "summary_large_image" },
  applicationName: "Pokodai 口袋",
  // iPhone home-screen app: full screen, short name under the icon.
  appleWebApp: { capable: true, title: "Pokodai", statusBarStyle: "default" },
  description: "不看陌生人的星星,看朋友的排名",
  // Google Search Console ownership proof (needed for Google sign-in branding). Not a secret.
  verification: { google: "D3F7eeWx-1FQMEARDLLjt6sJsGHiHNKCFZtAVevktEA" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Lets iPhone report the size of the swipe-up bar (env(safe-area-inset-bottom)),
  // so the bottom row can sit above it instead of on it.
  viewportFit: "cover",
  themeColor: "#F5F6F2",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant-TW">
      <body className={`${notoSans.variable} ${notoSerif.variable} antialiased`}>
        {/* Phone-width column; on desktop it just sits in the middle. */}
        <div className="mx-auto min-h-dvh w-full max-w-[430px] bg-bg">{children}</div>
      </body>
    </html>
  );
}
