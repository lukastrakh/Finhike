import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function PlaceNotFound() {
  const t = await getTranslations("place");
  return (
    <main id="sisalto" className="theme-light flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-5 py-24">
        <h1 className="font-heading text-3xl font-extrabold uppercase">
          {t("notFoundTitle")}
        </h1>
        <p className="mt-4 text-mist">{t("notFoundText")}</p>
        <Link
          href="/kartta"
          className="mt-8 inline-flex min-h-11 items-center self-start bg-snow px-5 text-sm font-semibold text-night hover:bg-ember hover:text-ink"
        >
          {t("backToMap")}
        </Link>
      </div>
    </main>
  );
}
