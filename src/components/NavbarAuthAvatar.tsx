"use client";
import React from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Avatar, Dropdown, Link, Spinner } from "@heroui/react";
import { paths } from "@/app/paths";
import { confirmDropNoteDrafts } from "@/features/notes/noteDrafts";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import DropdownBackdrop from "@/components/DropdownBackdrop";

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

  if (isLoading) {
    return <Spinner />;
  }

  if (!user) {
    return (
      <Link className={SIGN_IN_BUTTON_CLASSES} href={paths.auth()}>
        Sign In
      </Link>
    );
  }

  return (
    <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
      <Dropdown.Trigger className="shrink-0 rounded-full">
        <Avatar
          className="size-8 shrink-0 ring-2 ring-accent ring-offset-2 ring-offset-black transition-transform"
          size="sm"
        >
          <Avatar.Image
            alt={user?.name || "User"}
            src={user?.image ? user?.image : FALLBACK_AVATAR}
          />
          <Avatar.Fallback>{initialsOf(user?.name || "User")}</Avatar.Fallback>
        </Avatar>
      </Dropdown.Trigger>

      <DropdownBackdrop isOpen={isOpen} />

      <Dropdown.Popover
        className="min-w-[200px] rounded-[14px] bg-surface p-1 shadow-nextui-md"
        placement="bottom end"
      >
        <Dropdown.Menu
          aria-label="Profile Actions"
          className="gap-0.5 p-1"
          onAction={(key) => {
            if (key === "logout") {
              if (confirmDropNoteDrafts()) void signOut({ callbackUrl: paths.home() });
              return;
            }
            if (key === "account") router.push(paths.profiles());
            if (key === "favorites") router.push(paths.favorites());
            if (key === "watchlist") router.push(paths.watchlist());
            if (key === "upcoming") router.push(paths.upcoming());
            if (key === "lists") router.push(paths.lists());
          }}
        >
          <Dropdown.Item
            className="h-14 gap-2 rounded-[8px] px-2 py-1.5"
            id="profile"
            textValue={`Signed in as ${user?.email}`}
          >
            <div className="flex flex-col">
              <p className="font-semibold">Signed in as</p>
              <p className="font-semibold">{user?.email}</p>
            </div>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="account"
            textValue="Account"
          >
            <span>Account</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="favorites"
            textValue="Favorites"
          >
            <span>Favorites</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="watchlist"
            textValue="Watchlist"
          >
            <span>Watchlist</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.pick()}
            id="pick"
            textValue="Pick for me"
          >
            <span>Pick for me</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="upcoming"
            textValue="Upcoming"
          >
            <span>Upcoming</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.following()}
            id="following"
            textValue="Following"
          >
            <span>Following</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="lists"
            textValue="Lists"
          >
            <span>Lists</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.notes()}
            id="notes"
            textValue="Notes"
          >
            <span>Notes</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.history()}
            id="history"
            textValue="History"
          >
            <span>History</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            href={paths.stats()}
            id="stats"
            textValue="Stats"
          >
            <span>Stats</span>
          </Dropdown.Item>

          <Dropdown.Item
            className="gap-2 rounded-[8px] px-2 py-1.5"
            id="logout"
            textValue="Log Out"
            variant="danger"
          >
            <span>Log Out</span>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

export default NavbarAuthAvatar;
