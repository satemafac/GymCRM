import type { Metadata, Viewport } from "next";
import { ViewportFit } from "@/components/viewport-fit";
import { Barlow, Barlow_Condensed, Geist_Mono } from "next/font/google";
import "./globals.css";

// Athletic type system (design-system MASTER): Barlow for body/UI, Barlow Condensed
// for display/headings. Barlow isn't variable on Google Fonts, so weights are explicit.
const barlow = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Untapped Potential",
  description: "Your training platform — scheduling, coaching, and accountability.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Untapped" },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0d0d0d",
  // Required for env(safe-area-inset-*) to report anything but 0. Without
  // viewport-fit=cover iOS letterboxes the page inside the safe area, the insets read as
  // zero, and the bottom tab bar sits under the home indicator.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${barlow.variable} ${barlowCondensed.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* min-h-dvh, not min-h-full: the dynamic viewport unit tracks the real visible
          height on iOS, where 100% resolves against a layout viewport that can be inset. */}
      <body className="flex min-h-dvh flex-col">
        <ViewportFit />
        {children}
      </body>
    </html>
  );
}
