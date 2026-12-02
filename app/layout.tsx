import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import ServiceWorkerRegistration from "@/components/ServiceWorkerRegistration";
import QueryProvider from "@/app/providers/QueryProvider";
import StyledJsxRegistry from "./providers/StyledJsxRegistry";
import { Analytics } from "@vercel/analytics/next";
import SiteTracker from "@/app/components/SiteTracker";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
});

// viewportFit:"cover" is deliberately NOT set here. It was previously
// applied at this root layout for a /planner-only Android landscape
// black-bar fix -- but app/planner/layout.tsx already declares its own
// viewportFit:"cover" independently (added earlier, for iOS status-bar
// notch handling), so the root-level one was pure redundancy for the
// route it was meant to help and instead leaked "extend under the
// system UI" onto every OTHER route too -- the marketing site, /login,
// /admin -- none of which have the matching env(safe-area-inset-*)
// padding CalculatorLayoutClient.tsx's Header/ShellChrome carry. Real,
// confirmed regression from that: /login rendered with a huge dead gap
// below the form on a real Android phone (viewport-fit:cover reports the
// full physical screen height as the CSS viewport; this page's own
// content just sits near the top of it with nothing to fill the rest,
// reading as "vertically stretched"). Removing it here is a pure
// revert-to-default for every route except /planner, which is
// unaffected -- it never needed this one, it already has its own.
export const viewport: Viewport = {
  themeColor: "#111111",
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark",
};

// metadataBase is required for the relative og:image/twitter:image URLs
// Next generates from app/opengraph-image.tsx to resolve to absolute ones --
// without it, a shared link's preview image silently 404s for anyone whose
// previewer doesn't happen to fall back to the page's own origin.
const SITE_URL = "https://www.protankr.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "ProTankr",
  description: "The work layer for fuel haulers: plan, load, deliver and document every trip in one app.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ProTankr",
  },
  icons: {
    icon: "/icons/favicon.png",
    apple: "/icons/apple-touch-icon.png",
  },
  // Gives every standards-based link-preview generator (iMessage, WhatsApp,
  // Slack, most RCS clients) a real branded card to show for any shared
  // protankr.com URL, instead of nothing to go on -- see
  // app/opengraph-image.tsx's own header comment for why this was added.
  openGraph: {
    title: "ProTankr",
    description: "The work layer for fuel haulers: plan, load, deliver and document every trip in one app.",
    url: SITE_URL,
    siteName: "ProTankr",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ProTankr",
    description: "The work layer for fuel haulers: plan, load, deliver and document every trip in one app.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" style={{ colorScheme: "dark", background: "#111111" }}>
      <head>
        {/* theme-color itself comes from the `viewport` export below (Next's
            Metadata API) rather than a hardcoded tag here -- nested layouts
            (e.g. app/planner/layout.tsx) override it per-route, and a
            static tag here would coexist with that override ambiguously. */}
        <meta name="color-scheme" content="dark" />
      </head>
      <body
        className={`${outfit.variable} antialiased`}
        style={{ background: "#111111", colorScheme: "dark" }}
      >
        <ServiceWorkerRegistration />
        <SiteTracker />
        <Analytics />
        <StyledJsxRegistry>
          <QueryProvider>{children}</QueryProvider>
        </StyledJsxRegistry>
      </body>
    </html>
  );
}
