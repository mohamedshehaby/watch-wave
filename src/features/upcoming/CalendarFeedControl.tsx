"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { AlertDialog, Button, Description, Input, Label, Switch, TextField, toast } from "@heroui/react";
import { paths } from "@/app/paths";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { resetCalendarFeed, setCalendarFeed } from "@/lib/actions/calendarFeed";

type Change = "on" | "off" | "reset";

const CONFIRM = {
  off: {
    heading: "Turn off the calendar link?",
    body: "The link stops working, and calendars that use it stop updating.",
    action: "Turn off",
  },
  reset: {
    heading: "Reset the calendar link?",
    body: "The current link stops working at once. Calendars that use it stop updating until you add the new link.",
    action: "Reset link",
  },
};

/** Clipboard only, never the OS share sheet: the link is a secret, not something to post. */
async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied");
  } catch {
    toast.danger("Could not copy the link");
  }
}

/** The "Subscribe in your calendar" switch on /upcoming: off by default, on shows the private feed link. */
export default function CalendarFeedControl({ token: initialToken }: { token: string | null }) {
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const hydrated = useIsHydrated();
  const [token, setToken] = useState(initialToken);
  // Adopt the server's token when it changes (router.refresh() after another tab reset or turned off the
  // link), adjusting state during render so focus stays; an unchanged prop never overwrites this tab's answer.
  const [serverToken, setServerToken] = useState(initialToken);
  // This tab's latest answer, until the server's prop catches up with it. A refresh rendered before that
  // answer (turn on, then reset before the first refresh lands) carries an older, dead token: not adopted.
  const [awaiting, setAwaiting] = useState<{ token: string | null } | null>(null);
  if (initialToken !== serverToken) {
    setServerToken(initialToken);
    if (!awaiting) setToken(initialToken);
  }
  if (awaiting && initialToken === awaiting.token) setAwaiting(null);
  const [confirming, setConfirming] = useState<"off" | "reset" | null>(null);
  // The dialog keeps its last wording while it animates closed.
  const [lastConfirm, setLastConfirm] = useState<"off" | "reset">("off");
  const ask = (what: "off" | "reset") => {
    setLastConfirm(what);
    setConfirming(what);
  };

  const { mutate, isPending, variables } = useMutation({
    mutationFn: (change: Change) =>
      change === "reset" ? resetCalendarFeed() : setCalendarFeed({ enabled: change === "on" }),
    onError: () => saveFailedToast(),
    onSuccess: (result) => {
      if ("token" in result) {
        setToken(result.token);
        setAwaiting({ token: result.token });
      }
      // Confirmed: a router-cached /upcoming must not show a dead link on Back. Signed out: the refreshed
      // page redirects to /auth.
      router.refresh();
    },
  });

  // Moves with the press while the write is pending; settles on what the server answered.
  const on = isPending ? variables !== "off" : token !== null;
  // window is absent during SSR, so the links are relative until hydrated (no mismatch: see useIsHydrated).
  const path = token && paths.calendarFeed(token);
  const url = path && `${hydrated ? window.location.origin : ""}${path}`;
  const webcal = path && hydrated ? `webcal://${window.location.host}${path}` : null;
  const text = CONFIRM[lastConfirm];

  return (
    <div className="flex max-w-xl flex-col gap-3">
      <Switch
        isSelected={on}
        // Read-only, not disabled, while a write is pending: keeps focus and still announces the state.
        isReadOnly={isPending}
        onChange={(selected) => {
          if (isPending) return;
          if (selected) mutate("on");
          else ask("off");
        }}
      >
        <Switch.Content>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          Subscribe in your calendar
        </Switch.Content>
        <Description>
          A private link adds these episodes to Google, Apple or Outlook calendar. Anyone with this link can see
          which series you follow and which new episodes you have not watched.
        </Description>
      </Switch>
      {on && url && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <TextField className="w-full max-w-md" isReadOnly value={url}>
              <Label>Calendar link</Label>
              <Input />
            </TextField>
            <Button onPress={() => copyLink(url)} variant="secondary">
              Copy link
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            {webcal && (
              // A plain anchor: webcal:// is handed to the calendar app, never to the router.
              <a href={webcal} className="text-white underline-offset-4 hover:underline">
                Open in calendar app
              </a>
            )}
            <Button
              size="sm"
              variant="tertiary"
              isPending={isPending}
              onPress={() => {
                if (!isPending) ask("reset");
              }}
            >
              Reset link
            </Button>
          </div>
        </>
      )}

      <AlertDialog.Backdrop isOpen={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>{text.heading}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{text.body}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setConfirming(null)} variant="tertiary">
                Cancel
              </Button>
              <Button
                onPress={() => {
                  if (confirming) mutate(confirming);
                  setConfirming(null);
                }}
                variant="danger"
              >
                {text.action}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
