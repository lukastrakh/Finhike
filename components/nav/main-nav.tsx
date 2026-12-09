"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { ChevronIcon, GuidesIcon, MapIcon, OwnIcon, TripsIcon } from "@/components/nav/nav-icons";
import { guideTopics, sports } from "@/config/navigation";
import { planPath } from "@/config/site";

/** Pathname is null in the static prerender (Suspense fallback): nothing is active. */
function activeMatcher(pathname: string | null) {
  return (prefix: string) =>
    pathname !== null && (prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * usePathname() is runtime data under Cache Components, so each nav renders a
 * static fallback (no active item) and streams the pathname-aware version in.
 */
function WithPathname({ render }: { render: (pathname: string | null) => ReactNode }) {
  return <Suspense fallback={render(null)}><PathnameReader render={render} /></Suspense>;
}

function PathnameReader({ render }: { render: (pathname: string | null) => ReactNode }) {
  return render(usePathname());
}

/**
 * Desktop navigation (lg and up): Kartta, Oppaat ▾, Lajit ▾ on the left next
 * to the logo; Omat retket, Kirjaudu and the ember "Suunnittele retki" button
 * on the right.
 */
export function MainNav() {
  return <WithPathname render={(pathname) => <MainNavView pathname={pathname} />} />;
}

function MainNavView({ pathname }: { pathname: string | null }) {
  const t = useTranslations("site.nav");
  const isActive = activeMatcher(pathname);
  const link = (active: boolean) =>
    `flex min-h-11 items-center px-3 text-sm font-medium ${active ? "text-snow" : "text-mist hover:text-accent"} over-photo:text-white`;
  return (
    <>
      <nav aria-label={t("label")} className="hidden flex-1 items-center gap-1 lg:flex">
        <Link href="/kartta" className={link(isActive("/kartta"))} aria-current={isActive("/kartta") ? "page" : undefined}>
          {t("map")}
        </Link>
        <Dropdown label={t("guides")} active={isActive("/opas")} pathname={pathname}>
          <GuideLinks />
        </Dropdown>
        <Dropdown label={t("sports")} pathname={pathname}>
          <SportLinks />
        </Dropdown>
      </nav>
      <div className="hidden items-center gap-2 lg:flex">
        <Link href="/omat" className={link(isActive("/omat"))}>
          {t("own")}
        </Link>
        <LoginLink />
        <Link
          href={planPath}
          aria-current={isActive(planPath) ? "page" : undefined}
          className="inline-flex min-h-10 items-center bg-ember px-4 text-sm font-semibold text-ink [text-shadow:none] hover:bg-snow hover:text-night"
        >
          {t("plan")}
        </Link>
      </div>
    </>
  );
}

export function LoginLink() {
  const t = useTranslations("site.nav");
  return (
    <Link
      href="/kirjaudu"
      className="inline-flex min-h-10 items-center border border-line-strong px-4 text-sm font-medium text-snow hover:border-snow over-photo:border-white over-photo:text-white"
    >
      {t("login")}
    </Link>
  );
}

/** Links to the guide sections of /opas. */
export function GuideLinks({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations("guide.topics");
  return (
    <ul className="flex flex-col">
      {guideTopics.map((id) => (
        <li key={id}>
          <Link href={`/opas#${id}`} onClick={onNavigate} className="flex min-h-11 items-center px-4 text-sm text-mist hover:bg-canopy hover:text-snow">
            {t(`${id}.title`)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Sports from config/navigation.ts, or a "coming soon" note while empty. */
export function SportLinks({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations("site.nav");
  const locale = useLocale() as "fi" | "en";
  if (!sports.length) return <p className="px-4 py-3 text-sm text-stone">{t("sportsComingSoon")}</p>;
  return (
    <ul className="flex flex-col">
      {sports.map((s) => (
        <li key={s.slug}>
          <Link href={s.href} onClick={onNavigate} className="flex min-h-11 items-center px-4 text-sm text-mist hover:bg-canopy hover:text-snow">
            {s.name[locale] ?? s.name.fi}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Dropdown({
  label,
  active = false,
  pathname,
  children,
}: {
  label: string;
  active?: boolean;
  pathname: string | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        ref.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={ref}
      className="relative"
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-11 items-center gap-1.5 px-3 text-sm font-medium ${active || open ? "text-snow" : "text-mist hover:text-accent"} over-photo:text-white`}
      >
        {label}
        <ChevronIcon className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div
        id={id}
        hidden={!open}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) setOpen(false);
        }}
        className="absolute left-0 top-full z-30 min-w-64 border border-line-strong bg-forest py-2 shadow-[0_12px_32px_rgba(0,0,0,0.5)] [text-shadow:none]"
      >
        {children}
      </div>
    </div>
  );
}

/** Mobile bottom bar (below lg): Suunnittele, Kartta, Oppaat, Omat. */
export function BottomNav() {
  return <WithPathname render={(pathname) => <BottomNavView pathname={pathname} />} />;
}

const tabClass = (active: boolean) =>
  `flex h-full w-full flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium ${
    active ? "text-accent" : "text-mist hover:text-snow"
  }`;

function BottomNavView({ pathname }: { pathname: string | null }) {
  const t = useTranslations("site.nav");
  const isActive = activeMatcher(pathname);
  const [guidesOpen, setGuidesOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setGuidesOpen(false);
  }
  const navRef = useRef<HTMLElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!guidesOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setGuidesOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGuidesOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [guidesOpen]);

  const links = [
    { href: planPath, label: t("planShort"), icon: TripsIcon, active: isActive(planPath) || isActive("/reitit") },
    { href: "/kartta", label: t("map"), icon: MapIcon, active: isActive("/kartta") },
  ];
  const close = () => setGuidesOpen(false);
  return (
    <nav
      ref={navRef}
      aria-label={t("label")}
      className="fixed inset-x-0 bottom-0 z-40 h-[var(--bottom-nav-h)] border-t border-line bg-night/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden"
    >
      {/* Oppaat tab: list with sections Oppaat and Lajit, above the bar. */}
      <div
        id={panelId}
        hidden={!guidesOpen}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) close();
        }}
        className="absolute inset-x-0 bottom-full max-h-[70dvh] overflow-y-auto border-t border-line-strong bg-forest pb-2 pt-4 shadow-[0_-16px_40px_rgba(0,0,0,0.5)]"
      >
        <h2 className="px-4 text-sm font-semibold text-aurora">{t("guides")}</h2>
        <div className="mt-1">
          <GuideLinks />
        </div>
        <Link href="/opas" className="flex min-h-11 items-center px-4 text-sm font-medium text-accent hover:text-snow">
          {t("allGuides")}
        </Link>
        <h2 className="mt-4 px-4 text-sm font-semibold text-aurora">{t("sports")}</h2>
        <div className="mt-1">
          <SportLinks />
        </div>
      </div>
      <ul className="grid h-full grid-cols-4">
        {links.map(({ href, label, icon: Icon, active }) => (
          <li key={href}>
            <Link href={href} aria-current={active ? "page" : undefined} className={tabClass(active && !guidesOpen)}>
              <Icon />
              {label}
            </Link>
          </li>
        ))}
        <li>
          <button
            type="button"
            aria-expanded={guidesOpen}
            aria-controls={panelId}
            onClick={() => setGuidesOpen((v) => !v)}
            className={tabClass(guidesOpen || isActive("/opas"))}
          >
            <GuidesIcon />
            {t("guides")}
          </button>
        </li>
        <li>
          <Link href="/omat" aria-current={isActive("/omat") ? "page" : undefined} className={tabClass(isActive("/omat") && !guidesOpen)}>
            <OwnIcon />
            {t("ownShort")}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
