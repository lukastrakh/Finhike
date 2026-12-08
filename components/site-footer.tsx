import { getTranslations } from "next-intl/server";

export async function SiteFooter() {
  const t = await getTranslations("site");
  return (
    <footer className="border-t border-line bg-[#080c0a] print:hidden">
      <div className="mx-auto max-w-[1280px] px-5 pb-12 pt-10 text-[0.8125rem] text-stone md:px-8">
        <div className="font-heading text-base font-extrabold tracking-[0.08em] text-snow">{t("brand")}</div>
        <p className="mt-3 max-w-[560px] leading-relaxed">{t("footer.sources")}</p>
      </div>
    </footer>
  );
}
