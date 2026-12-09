import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { GearListView } from "@/components/gear/gear-list-view";
import { SiteFooter } from "@/components/site-footer";
import { getPartnerProducts } from "@/lib/gear/partners";
import { getGearList } from "@/lib/gear/service";

/*
 * Shared gear list (SPEC "Varustelista": jaettava linkki share_token-avaimella).
 * Stored lists never change; ticks live in the browser. Not indexed.
 */

type Props = PageProps<"/varustelista/[token]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { token } = await props.params;
  const list = await getGearList(token);
  const t = await getTranslations("gear");
  return {
    title: list ? t("metaTitle", { route: list.inputs.route.title }) : t("notFoundTitle"),
    robots: { index: false, follow: false },
    alternates: { canonical: `/varustelista/${token}` },
  };
}

export default function GearListPage(props: Props) {
  return (
    <>
      <main id="sisalto" className="theme-light flex-1">
        <Suspense fallback={<Skeleton />}>
          <Content params={props.params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

function Skeleton() {
  return (
    <div className="page-wrap py-12" aria-hidden="true">
      <div className="h-4 w-40 bg-canopy" />
      <div className="mt-6 h-14 w-2/3 bg-canopy" />
      <div className="mt-12 h-96 bg-forest" />
    </div>
  );
}

async function Content({ params }: Pick<Props, "params">) {
  const { token } = await params;
  const [list, partners] = await Promise.all([getGearList(token), getPartnerProducts()]);
  if (!list) notFound();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const shareUrl = host ? `${proto}://${host}/varustelista/${token}` : `/varustelista/${token}`;
  return <GearListView list={list} shareUrl={shareUrl} partners={partners} />;
}
