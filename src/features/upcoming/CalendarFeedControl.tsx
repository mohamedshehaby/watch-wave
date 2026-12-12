"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { AlertDialog, Button, Description, Input, Label, Switch, TextField, toast } from "@heroui/react";
import { paths } from "@/app/paths";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { resetCalendarFeed, setCalendarFeed } from "@/lib/actions/calendarFeed";

type Change = "on" | "off" | "reset";


/** The "Subscribe in your calendar" switch on /upcoming: off by default, on shows the private feed link. */
export default function CalendarFeedControl({ token: initialToken }: { token: string | null }) {
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const t = useTranslations("library.client.calendar");
  const tToast = useTranslations("common.toast");
  /** Clipboard only, never the OS share sheet: the link is a secret, not something to post. */
  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(tToast("linkCopied"));
    } catch {
      toast.danger(tToast("linkCopyFailed"));
    }
  };
  const hydrated = useIsHydrated();
  const [token, setToken] = useState(initialToken);
  // Adopt the server's token when it changes (router.refresh() after another tab reset or turned off the
  // link), adjusting state during render so focus stays; an unchanged prop never overwrites this tab's answer.
  const [serverToken, setServerToken] = useState(initialToken);
  // This tab's latest answer, until the server's prop catches up with it. A refresh rendered before that
  // answer (turn on, then reset before the first refresh lands) carries an older, dead token: not adopted.
  const [awaiting, setAwaiting] = useState<{ token: string | null } | null>(null);
  // Cleared only when the prop changes to the answer: an unchanged prop can equal it by coincidence (on, then
  // off before the first refresh lands: the old null), and that late refresh would then bring a dead token back.
  // ponytail: two known gaps. A null answer can still be matched by an older off-state refresh (off, on, off
  // before any refresh lands: the first refresh's null clears the wait, the second brings the dead token back
  // until the third lands). And if refreshes coalesce so the prop never moves, a change made elsewhere is
  // adopted only after this tab's next write. Both are transient; passing a server version (updatedAt)
  // through the view and the action, and adopting only a newer prop, would close both.
  if (initialToken !== serverToken) {
    setServerToken(initialToken);
    if (!awaiting) setToken(initialToken);
    else if (initialToken === awaiting.token) setAwaiting(null);
  }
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
          {t("subscribe")}
        </Switch.Content>
        <Description>
          {t("disclosure")}
        </Description>
      </Switch>
      {on && url && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <TextField className="w-full max-w-md" isReadOnly value={url}>
              <Label>{t("linkLabel")}</Label>
              {/* A URL: left to right in both languages. */}
              <Input dir="ltr" />
            </TextField>
            <Button onPress={() => copyLink(url)} variant="secondary">
              {t("copyLink")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            {webcal && (
              // A plain anchor: webcal:// is handed to the calendar app, never to the router.
              <a href={webcal} className="text-white underline-offset-4 hover:underline">
                {t("openInApp")}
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
              {t("resetLink")}
            </Button>
          </div>
        </>
      )}

      <AlertDialog.Backdrop isOpen={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>{t(`confirm.${lastConfirm}.heading`)}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t(`confirm.${lastConfirm}.body`)}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setConfirming(null)} variant="tertiary">
                {t("cancel")}
              </Button>
              <Button
                onPress={() => {
                  if (confirming) mutate(confirming);
                  setConfirming(null);
                }}
                variant="danger"
              >
                {t(`confirm.${lastConfirm}.action`)}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
