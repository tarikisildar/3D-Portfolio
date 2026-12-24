import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import SiteWrapper from "@/components/layout/SiteWrapper";
import { Analytics } from '@vercel/analytics/react';
import GoogleAnalytics from "@/components/GoogleAnalytics";
import PageViewTracker from "@/components/PageViewTracker";
import { SITE_DESCRIPTION, SITE_NAME } from "./metadata";

/**
 * One family, doing two jobs through its width axis.
 *
 * Archivo is a grotesque with a real `wdth` axis, so display type can be set
 * wide and tight — the lettering of a drawing-set title block — while the same
 * family at normal width handles running text. Width, rather than a second
 * typeface, is what carries the personality here.
 */
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

// Share pictures and canonical links need full addresses. On Vercel that is
// the project's own domain, or a preview's address when there is none.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;

// Each page adds its own title, description and picture; see metadata.ts.
export const metadata: Metadata = {
  metadataBase: new URL(host ? `https://${host}` : `http://localhost:${process.env.PORT ?? 3000}`),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
};

// The plaster, so a phone's browser chrome continues the page.
export const viewport: Viewport = { themeColor: "#ede4d6" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${archivo.variable} antialiased`}
      >
        {/* The year is read here, on the server: read in the browser, a page
            built in December would not match itself in January. */}
        <SiteWrapper year={new Date().getFullYear()}>{children}</SiteWrapper>
        <Analytics />
        <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_ID || ''} />
        <PageViewTracker />
      </body>
    </html>
  );
}
