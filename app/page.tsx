import { getTranslations } from "next-intl/server";

export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-4 px-4 py-16">
      <h1 className="font-heading text-4xl font-semibold text-moss sm:text-5xl">
        {t("title")}
      </h1>
      <p className="text-lg">{t("lead")}</p>
      <span className="w-fit rounded-full bg-ember px-4 py-2 text-sm font-medium text-ink">
        {t("comingSoon")}
      </span>
    </main>
  );
}
