"use client";
import React from "react";

import { Badge, Link } from "@heroui/react";
import { paths } from "@/app/paths";
import NavbarAuthAvatar from "@/components/NavbarAuthAvatar";
import NavbarDropdown, { type NavListKind } from "@/components/NavbarDropdown";
import SearchBox from "@/features/search/SearchBox";
import CommandPalette from "@/features/search/CommandPalette";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { ARABIC_RELEASED } from "@/i18n/release";
import { useTranslations } from "next-intl";

const MOVIE_MENU_ITEMS: NavListKind[] = [
  "trending",
  "now_playing",
  "popular",
  "top_rated",
  "upcoming",
];

const SERIES_MENU_ITEMS: NavListKind[] = [
  "trending",
  "on_the_air",
  "popular",
  "top_rated",
  "airing_today",
];

const MOBILE_MENU_ID = "navbar-mobile-menu";

const NAV_LINK_CLASSES =
  "relative inline-flex items-center rounded-none text-base font-normal text-foreground no-underline transition-opacity hover:no-underline hover:opacity-80";

/** The brand + section links, shared by the desktop bar and the mobile menu. */
function NavbarLinks({ inMenu = false }: { inMenu?: boolean }) {
  const t = useTranslations("common.nav");

  return (
    <>
      <li className="flex shrink grow-0 basis-0 box-border list-none flex-row flex-nowrap items-center justify-start bg-transparent text-base whitespace-nowrap no-underline">
        <Link className={NAV_LINK_CLASSES} href={paths.home()}>
          <p className="font-bold cursor-pointer text-inherit">Watch Wave</p>
        </Link>
      </li>

      <li className="box-border list-none text-base whitespace-nowrap">
        <Link className={NAV_LINK_CLASSES} href={paths.trending()}>
          {t("trending")}
        </Link>
      </li>

      <NavbarDropdown kind="movies" title={t("movies")} menuItems={MOVIE_MENU_ITEMS} />
      <NavbarDropdown kind="series" title={t("series")} menuItems={SERIES_MENU_ITEMS} />

      <li className="box-border list-none text-base whitespace-nowrap">
        <Link className={NAV_LINK_CLASSES} href={paths.people()}>
          {t("people")}
        </Link>
      </li>

      {/* Hidden from the desktop bar below lg: with Trending and People added, the
          row no longer fits beside the search box at tablet widths. The mobile
          menu always shows it. */}
      <li
        className={`box-border list-none text-base whitespace-nowrap ${inMenu ? "" : "hidden lg:list-item"}`}
      >
        <Badge.Anchor>
          {/* Not a HeroUI Link: `isDisabled` there drops the href (which would
              change the link count the baseline was captured with) and the
              component takes no tabIndex, so a plain anchor carries the same
              classes while staying out of the tab order and inert. */}
          <a
            aria-disabled="true"
            className={`${NAV_LINK_CLASSES} h-fit w-fit cursor-default opacity-50 pointer-events-none`}
            href="#"
            tabIndex={-1}
          >
            {t("torrentSearch")}
          </a>
          {/* rtl:right-auto: HeroUI's top-right placement pins `right: 0`; in RTL `end-[5%]` sets `left`, and the two together stretched the badge over the label. */}
          <Badge
            className="absolute top-[5%] end-[5%] min-h-0 min-w-0 transform-none translate-x-1/2 -translate-y-1/2 rtl:-translate-x-1/2 rtl:right-auto flex-wrap place-content-center rounded-full border-2 border-background bg-danger px-1 text-xs leading-4 font-normal subpixel-antialiased text-danger-foreground"
            color="danger"
            size="sm"
          >
            <Badge.Label className="px-0">{t("soon")}</Badge.Label>
          </Badge>
        </Badge.Anchor>
      </li>
    </>
  );
}

/**
 * HeroUI v3 removed the whole `Navbar` family, so the sticky/blurred bar, the
 * responsive split and the mobile menu toggle are plain markup here.
 */
function Navbar() {
  const t = useTranslations("common.nav");
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const headerRef = React.useRef<HTMLElement>(null);
  const toggleRef = React.useRef<HTMLButtonElement>(null);

  // v2's NavbarMenu locked body scroll and closed on Escape.
  React.useEffect(() => {
    if (!isMenuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // The menu covers the page, so Tab must not walk into what is under it: the layout's skip link, <main>
    // and footer (the bar's siblings) are inert while it is open. Not the toast region, which is one too.
    const covered = Array.from(headerRef.current?.parentElement?.children ?? []).filter(
      (element) => element.matches('main, footer, a[href="#main"]') && !element.hasAttribute("inert"),
    );
    for (const element of covered) element.setAttribute("inert", "");

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsMenuOpen(false);
      // Focus may be on a menu link that is about to unmount.
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      for (const element of covered) element.removeAttribute("inert");
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isMenuOpen]);

  return (
    // The banner landmark; the navigation landmark is the bar inside it, which also holds the mobile menu.
    <header
      className="sticky top-0 inset-x-0 z-40 flex h-auto w-full items-center justify-center border-b border-ink/15 bg-background/70 backdrop-blur-lg backdrop-saturate-150 data-[menu-open=true]:border-none data-[menu-open=true]:backdrop-blur-xl"
      data-menu-open={isMenuOpen}
      ref={headerRef}
      style={{ "--navbar-height": "4rem" } as React.CSSProperties}
    >
      <nav
        aria-label={t("label")}
        className="relative z-40 flex h-[var(--navbar-height)] w-full max-w-[1024px] flex-row flex-nowrap items-center justify-between gap-4 px-6"
      >
        <div className="flex h-full grow-0 flex-row flex-nowrap items-center justify-center gap-4 sm:hidden">
          <button
            aria-controls={MOBILE_MENU_ID}
            aria-expanded={isMenuOpen}
            className="group flex h-full w-6 items-center justify-center rounded-[8px] outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
            data-open={isMenuOpen}
            onClick={() => setIsMenuOpen((open) => !open)}
            ref={toggleRef}
            type="button"
          >
            <span className="sr-only">
              {isMenuOpen ? t("closeMenu") : t("openMenu")}
            </span>
            <span className="pointer-events-none flex h-full w-full flex-col items-center justify-center text-inherit transition-opacity before:block before:h-px before:w-6 before:-translate-y-1 before:rotate-0 before:bg-current before:transition-transform before:duration-150 before:content-[''] after:block after:h-px after:w-6 after:translate-y-1 after:rotate-0 after:bg-current after:transition-transform after:duration-150 after:content-[''] group-data-[open=true]:before:translate-y-px group-data-[open=true]:before:rotate-45 group-data-[open=true]:after:translate-y-0 group-data-[open=true]:after:-rotate-45" />
          </button>
        </div>

        <ul className="hidden h-full grow shrink basis-0 flex-row flex-nowrap items-center justify-start gap-4 sm:flex">
          <NavbarLinks />
        </ul>

        {/* gap-2 below lg: with the theme switcher added, gap-4 made the bar 18px wider than a 768px screen. */}
        <div className="flex h-full flex-1 basis-0 flex-row flex-nowrap items-center justify-end gap-2 lg:gap-4">
          {/* Desktop: the field opens the search overlay instead of taking
              inline input. The mobile menu below still renders the real
              SearchBox, which navigates straight to /search. */}
          <div className="hidden min-w-0 flex-1 items-center justify-end sm:flex">
            <CommandPalette />
          </div>

          <LanguageSwitcher className="hidden sm:inline-flex" />

          <ThemeSwitcher className="hidden sm:inline-flex" />

          <NavbarAuthAvatar />
        </div>

        {/* Inside <nav> (its links are navigation, and the harness selects `nav ul[data-open]`). It is
            `fixed`, so it takes no part in the bar's row; the header's backdrop filter is what it is fixed to. */}
        {isMenuOpen && (
          <ul
            className="fixed inset-x-0 bottom-0 top-[var(--navbar-height)] z-30 flex h-[calc(100vh-var(--navbar-height))] w-screen max-w-full flex-col gap-2 overflow-y-auto bg-background/70 in-[.light]:bg-background/95 px-6 pt-2 backdrop-blur-xl backdrop-saturate-150"
            data-open={isMenuOpen}
            id={MOBILE_MENU_ID}
          >
            <li className="box-border list-none py-2">
              <SearchBox id="search-mobile" className="w-full" />
            </li>
            <NavbarLinks inMenu />
            {ARABIC_RELEASED && (
              <li className="box-border list-none py-2">
                <LanguageSwitcher />
              </li>
            )}
            <li className="box-border list-none py-2">
              <ThemeSwitcher showLabel />
            </li>
          </ul>
        )}
      </nav>
    </header>
  );
}

export default Navbar;
