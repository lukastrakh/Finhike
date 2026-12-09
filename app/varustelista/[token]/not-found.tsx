import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function GearListNotFound() {
  const t = await getTranslations("gear");
  return (
    <div className="theme-light flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-5 py-24">
        <h1 className="font-heading text-3xl font-extrabold uppercase">
          {t("notFoundTitle")}
        </h1>
        <p className="mt-4 text-mist">{t("notFoundText")}</p>
        <div className="mt-8">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center bg-ember px-5 text-sm font-semibold text-ink hover:bg-snow hover:text-night"
          >
            {t("toHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}
