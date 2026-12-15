import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import ScrollProgress from "@/components/ui/ScrollProgress";
import MotionPrefs from "@/components/providers/MotionPrefs";
import { smartAppBanner } from "@/lib/app-links";
import { CmsPage } from "@/lib/cms";
import { robotsFor } from "@/lib/search-index";

const manrope = Manrope({
  subsets: ['latin', 'latin-ext'],
  weight: ['200', '300', '400', '500', '600', '700', '800'],
  variable: '--font-manrope-sans',
  display: 'swap',
  preload: true,
});

// Every route renders per request (the pages say so too). The layout wraps CmsPage, so this also
// keeps the built-in 404 (/_not-found) from being prerendered with one task's CMS blocks.
export const dynamic = "force-dynamic";

const SITE_TITLE = "SKY LAB Bilgisayar Bilimleri Kulübü";
const SITE_DESCRIPTION =
  "SKY LAB, Yıldız Teknik Üniversitesi Bilgisayar Bilimleri Kulübü. Ekiplerimizde proje geliştiriyor; ARTLAB, SKYDAYS ve YILDIZJAM'i düzenliyoruz.";

export async function generateMetadata(): Promise<Metadata> {
  // The page's address, as src/middleware.ts passes it on.
  const request = await headers();
  return {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    openGraph: { title: SITE_TITLE, description: SITE_DESCRIPTION },
    twitter: { title: SITE_TITLE, description: SITE_DESCRIPTION },
    robots: robotsFor(),
    itunes: smartAppBanner(process.env.NEXTAUTH_URL, request.get("x-pathname")),
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" suppressHydrationWarning> 
      <body
        className={`${manrope.variable} font-sans antialiased`}
        suppressHydrationWarning
      >
        <MotionPrefs>
          <ScrollProgress/>
          <CmsPage>
            <main>{children}</main>
          </CmsPage>
        </MotionPrefs>
      </body>
    </html>
  );
}
