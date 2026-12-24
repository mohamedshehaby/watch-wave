"use client";
import React from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Avatar, Dropdown, Link, Spinner } from "@heroui/react";
import { paths } from "@/app/paths";
import { confirmDropNoteDrafts } from "@/features/notes/noteDrafts";
import { signOut } from "next-auth/react";
import { useRouter } from "@/i18n/navigation";
import DropdownBackdrop from "@/components/DropdownBackdrop";
import { useLocale, useTranslations } from "next-intl";
import { localizeHref } from "@/i18n/href";

const FALLBACK_AVATAR = "https://i.pravatar.cc/150?u=a042581f4e29026704d";

/**
 * HeroUI v3's Button is not polymorphic, so the "Sign In" call to action stays
 * a real anchor and borrows the button's BEM classes (the documented way to
 * apply component styles to another element).
 */
const SIGN_IN_BUTTON_CLASSES =
  "button button--primary h-10 min-w-20 gap-2 rounded-[12px] px-4 text-sm font-normal subpixel-antialiased shadow-lg shadow-accent/40 no-underline transition-opacity hover:no-underline hover:opacity-80 md:h-10";

function initialsOf(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

function NavbarAuthAvatar() {
  const { user, isLoading } = useCurrentUser();
  const [isOpen, setIsOpen] = React.useState(false);
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("common.userMenu");
  const tNav = useTranslations("common.nav");
  const tA11y = useTranslations("common.a11y");

  if (isLoading) {
    return <Spinner aria-label={tA11y("loading")} />;
  }

  if (!user) {
    return (
      <Link className={SIGN_IN_BUTTON_CLASSES} href={paths.auth()}>
        {tNav("signIn")}
      </Link>
    );
  }

  return (
    <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
      {/* Named for what it opens; the image's alt alone read as just the user's name. The alt stays: the
          signed-in harness finds this button by it. */}
      <Dropdown.Trigger
        aria-label={t("trigger", { name: user?.name || t("userFallback") })}
        className="shrink-0 rounded-full"
      >
        <Avatar
          className="size-8 shrink-0 ring-2 ring-accent ring-offset-2 ring-offset-background transition-transform"
          size="sm"
        >
          <Avatar.Image
            alt={user?.name || t("userFallback")}
            src={user?.image ? user?.image : FALLBACK_AVATAR}
          />
          <Avatar.Fallback>{initialsOf(user?.name || t("userFallback"))}</Avatar.Fallback>
        </Avatar>
      </Dropdown.Trigger>

      <DropdownBackdrop isOpen={isOpen} />

      <Dropdown.Popover
        className="min-w-[200px] rounded-[14px] bg-surface p-1 shadow-nextui-md"
        placement="bottom end"
      >
        <Dropdown.Menu
          aria-label={t("label")}
          className="gap-0.5 p-1"
          onAction={(key) => {
            if (key === "logout") {
              if (confirmDropNoteDrafts(t("unsavedNote"))) void signOut({ callbackUrl: localizeHref(paths.home(), locale) });
              return;
            }
            if (key === "account") router.push(paths.profiles());
            if (key === "favorites") router.push(paths.favorites());
            if (key === "watchlist") router.push(paths.watchlist());
            if (key === "upcoming") router.push(paths.upcoming());
            if (key === "lists") router.push(paths.lists());
            // Static files outside the locale segment (localizeHref leaves it alone): a full load, not the router.
            if (key === "tuner") window.location.assign(localizeHref(paths.tuner(), locale));
          }}
        >
          <Dropdown.Item
            className="h-14 gap-2 rounded-[8px] px-2 py-1.5"
            id="profile"
            textValue={t("signedInAsEmail", { email: user?.email ?? "" })}
          >
            <div className="flex flex-col">
              <p className="font-semibold">{t("signedInAs")}</p>
              <p className="font-semibold">{user?.email}</p>
            </div>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="account"
            textValue={t("account")}
          >
            <span>{t("account")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="favorites"
            textValue={t("favorites")}
          >
            <span>{t("favorites")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="watchlist"
            textValue={t("watchlist")}
          >
            <span>{t("watchlist")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.pick()}
            id="pick"
            textValue={t("pick")}
          >
            <span>{t("pick")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="upcoming"
            textValue={t("upcoming")}
          >
            <span>{t("upcoming")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.following()}
            id="following"
            textValue={t("following")}
          >
            <span>{t("following")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="lists"
            textValue={t("lists")}
          >
            <span>{t("lists")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.notes()}
            id="notes"
            textValue={t("notes")}
          >
            <span>{t("notes")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.history()}
            id="history"
            textValue={t("history")}
          >
            <span>{t("history")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.stats()}
            id="stats"
            textValue={t("stats")}
          >
            <span>{t("stats")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="tuner"
            textValue={t("liveTv")}
          >
            <span>{t("liveTv")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="logout"
            textValue={t("logOut")}
            variant="danger"
          >
            <span>{t("logOut")}</span>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

export default NavbarAuthAvatar;
