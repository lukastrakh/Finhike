import Link from "next/link";
import { getTranslations } from "next-intl/server";

const links = [
  { href: "/tietoa", key: "about" },
  { href: "/tietoa#pisteet", key: "scoring" },
  { href: "/tietoa#lahteet", key: "sources" },
  { href: "/yhteistyo", key: "partners" },
  { href: "/tietosuoja", key: "privacy" },
  { href: "/kayttoehdot", key: "terms" },
] as const;

export async function SiteFooter() {
  const t = await getTranslations("site");
  return (
    <footer className="border-t border-line bg-[#080c0a] print:hidden">
      <div className="page-wrap flex flex-col gap-8 pb-12 pt-10 text-[0.8125rem] text-stone lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-[560px]">
          <div className="font-heading text-base font-extrabold tracking-[0.08em] text-snow">{t("brand")}</div>
          <p className="mt-3 leading-relaxed">{t("footer.sources")}</p>
        </div>
        <nav aria-label={t("footer.label")}>
          <ul className="grid grid-cols-2 gap-x-10 sm:grid-cols-3">
            {links.map((l) => (
              <li key={l.key}>
                <Link href={l.href} className="flex min-h-11 items-center text-mist hover:text-accent">
                  {t(`footer.links.${l.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
