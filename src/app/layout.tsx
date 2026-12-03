import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { VercelTelemetry } from "@/components/observability/VercelTelemetry";
import { ToastProvider } from "@/components/ui/ToastProvider";
import "./globals.css";

const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-inter",
});

const spaceGrotesk = localFont({
  src: "./fonts/space-grotesk-latin.woff2",
  weight: "600 700",
  style: "normal",
  display: "swap",
  variable: "--font-brand",
});

const APP_METADATA_BASE = (() => {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!raw) return new URL("https://duedude.vercel.app");
  try {
    return new URL(raw);
  } catch {
    return new URL("https://duedude.vercel.app");
  }
})();

export const metadata: Metadata = {
  metadataBase: APP_METADATA_BASE,
  title: "DueDude — Shared Expense Splitter",
  description:
    "Split shared PKR bills accurately, track group balances, and settle up in the fewest transfers.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon.ico", sizes: "48x48" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  manifest: "/site.webmanifest",
  openGraph: {
    title: "DueDude — Shared Expense Splitter",
    description:
      "Split shared PKR bills accurately, track group balances, and settle up in the fewest transfers.",
    images: [
      {
        url: "/og-image-light.png",
        width: 1200,
        height: 630,
        alt: "DueDude — Shared Expense Splitter",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-visual",
  themeColor: "#111111",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <ToastProvider>{children}</ToastProvider>
        <VercelTelemetry />
      </body>
    </html>
  );
}
