import type { Metadata, Viewport } from "next";
import { Archivo, Inter } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";

import { BottomNav } from "@/components/nav/main-nav";
import { SiteHeader } from "@/components/site-header";
import { ogLocale, siteName, siteUrl } from "@/config/site";

import "./globals.css";

/*
 * Only the latin subset is preloaded: it covers Finnish (ä, ö, å) and
 * typographic dashes and quotes. Rare latin-ext letters (š, ž) fall back to
 * the system font; preloading latin-ext doubled the font bytes.
 */
/** Headings: Archivo with the width axis, used at 125 % (Archivo Expanded). */
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");
  return {
    metadataBase: siteUrl(),
    title: { default: t("title"), template: `%s | ${siteName}` },
    description: t("description"),
    applicationName: siteName,
    openGraph: { siteName, locale: ogLocale, type: "website", title: t("title"), description: t("description") },
    twitter: { card: "summary_large_image", title: t("title"), description: t("description") },
  };
}

export const viewport: Viewport = {
  themeColor: "#0a0f0d",
  colorScheme: "dark",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      className={`${archivo.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col pb-[var(--bottom-nav-h)] font-sans print:pb-0">
        <NextIntlClientProvider>
          <SiteHeader />
          {children}
          <BottomNav />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
