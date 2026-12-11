"use client";
import React from "react";
import { Button, Dropdown } from "@heroui/react";
import { paths } from "@/app/paths";
import { useTranslations } from "next-intl";
import DropdownBackdrop from "@/components/DropdownBackdrop";

/**
 * `@nextui-org/shared-icons` has no HeroUI v3 counterpart, so the chevron the
 * v2 trigger rendered is inlined verbatim.
 */
function ChevronDown() {
  return (
    <svg
      aria-hidden="true"
      className="mx-0 my-0 size-4"
      fill="none"
      focusable="false"
      height="16"
      tabIndex={-1}
      viewBox="0 0 24 24"
      width="16"
    >
      <path
        d="m19.92 8.95-6.52 6.52c-.77.77-2.03.77-2.8 0L4.08 8.95"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeMiterlimit="10"
        strokeWidth="1.5"
      />
    </svg>
  );
}

/** The list kinds the two menus offer; each has a label under `common.nav.lists`. */
export type NavListKind =
  | "trending"
  | "now_playing"
  | "popular"
  | "top_rated"
  | "upcoming"
  | "on_the_air"
  | "airing_today";

function NavbarDropdown({
  kind,
  title,
  menuItems,
}: {
  kind: "movies" | "series";
  title: string;
  menuItems: NavListKind[];
}) {
  const t = useTranslations("common.nav.lists");
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <li className="box-border list-none text-base whitespace-nowrap">
      <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
        <Button
          className="h-10 w-fit min-w-20 gap-2 rounded-[8px] bg-transparent p-0 text-sm font-normal subpixel-antialiased text-white hover:bg-transparent md:h-10 [&[aria-expanded=true]:not(:active)]:transform-none"
          variant="ghost"
        >
          {title}
          <ChevronDown />
        </Button>

        <DropdownBackdrop isOpen={isOpen} />

        <Dropdown.Popover className="min-w-[200px] rounded-[14px] bg-surface p-1 shadow-nextui-md">
          <Dropdown.Menu aria-label={title} className="gap-0.5 p-1">
            {menuItems.map((item, index) => {
              const label = t(item);

              return (
                <Dropdown.Item
                  className="gap-4 rounded-[8px] px-2 py-1.5 text-lg font-normal text-foreground"
                  href={
                    kind === "movies" ? paths.movies(item) : paths.series(item)
                  }
                  id={`${item}-${index}`}
                  key={`${item}-${index}`}
                  textValue={label}
                >
                  {label}
                </Dropdown.Item>
              );
            })}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    </li>
  );
}

export default NavbarDropdown;
