import type { Metadata, Viewport } from "next";
import "@fontsource/playfair-display/500.css";
import "@fontsource/playfair-display/600.css";
import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/600.css";
import "@fontsource/source-sans-3/700.css";
import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/500.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Infoskjerm",
  robots: { index: false, follow: false },
  // «Legg til på Hjem-skjerm» på iPad/iPhone åpner siden uten Safari-menyene.
  // Statuslinjen (klokke, batteri) får sin egen stripe over innholdet, i fargen fra themeColor.
  // Ingen manifest med start_url: da husker iPad hele adressen, inkludert ?key=…
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Infoskjerm" },
  other: { "apple-mobile-web-app-capable": "yes" }, // eldre iPadOS
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nb">
      <body>{children}</body>
    </html>
  );
}
