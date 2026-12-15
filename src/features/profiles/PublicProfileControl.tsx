"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { AlertDialog, Button, Description, Input, Label, Switch, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import { useShareLink } from "@/features/common/ShareButton";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { localizeHref } from "@/i18n/href";
import { setPublicProfile } from "@/lib/actions/publicProfile";

/** The "Share a public profile" switch on /profiles: off by default, on shows the public link. */
export default function PublicProfileControl({ token: initialToken }: { token: string | null }) {
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  // This link is meant to be posted, so the OS share sheet is welcome (unlike the calendar feed's secret).
  const shareLink = useShareLink();
  const hydrated = useIsHydrated();
  const t = useTranslations("account.client.publicProfile");
  const locale = useLocale();
  const [token, setToken] = useState(initialToken);
  // Adopt the server's token when it changes (router.refresh() after another tab turned it off or on),
  // adjusting state during render so focus stays; an unchanged prop never overwrites this tab's answer.
  const [serverToken, setServerToken] = useState(initialToken);
  // This tab's latest answer, until the server's prop catches up with it. A refresh rendered before that
  // answer (on, off, on again before the first refresh lands) carries an older, dead token: not adopted.
  const [awaiting, setAwaiting] = useState<{ token: string | null } | null>(null);
  // Cleared only when the prop changes to the answer: an unchanged prop can equal it by coincidence (on, then
  // off before the first refresh lands: the old null), and that late refresh would then bring a dead token back.
  // ponytail: the same two known gaps as ShareListControl and CalendarFeedControl (an older off-state refresh
  // can match a null answer; coalesced refreshes adopt another tab's change only after this tab's next
  // write). Both are transient; a server version (createdAt) through the view and the action would close them.
  if (initialToken !== serverToken) {
    setServerToken(initialToken);
    if (!awaiting) setToken(initialToken);
    else if (initialToken === awaiting.token) setAwaiting(null);
  }
  const [confirming, setConfirming] = useState(false);

  const { mutate, isPending, variables } = useMutation({
    mutationFn: (enabled: boolean) => setPublicProfile({ enabled }),
    onError: () => saveFailedToast(),
    onSuccess: (result) => {
      if ("token" in result) {
        setToken(result.token);
        setAwaiting({ token: result.token });
      }
      // Confirmed: a router-cached /profiles must not show a dead link on Back. Signed out: the refreshed
      // page redirects to /auth.
      router.refresh();
    },
  });

  // Moves with the press while the write is pending; settles on what the server answered.
  const on = isPending ? variables === true : token !== null;
  // window is absent during SSR, so the link is relative until hydrated (no mismatch: see useIsHydrated).
  // The link opens the profile in the owner's current language (/ar/u/<token> on an Arabic page).
  const url = token && `${hydrated ? window.location.origin : ""}${localizeHref(paths.publicProfile(token), locale)}`;

  return (
    <div className="flex max-w-xl flex-col gap-3">
      <Switch
        isSelected={on}
        // Read-only, not disabled, while a write is pending: keeps focus and still announces the state.
        isReadOnly={isPending}
        onChange={(selected) => {
          if (isPending) return;
          if (selected) mutate(true);
          else setConfirming(true);
        }}
      >
        <Switch.Content>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          {t("toggle")}
        </Switch.Content>
        <Description>{t("description")}</Description>
      </Switch>
      {on && token && url && (
        <div className="flex flex-wrap items-end gap-2">
          <TextField className="w-full max-w-md" isReadOnly value={url}>
            <Label>{t("linkLabel")}</Label>
            {/* A URL: left to right in both languages. */}
            <Input dir="ltr" />
          </TextField>
          <Button onPress={() => shareLink(t("shareTitle"), url)} variant="secondary">
            {t("copy")}
          </Button>
          <Link
            href={paths.publicProfile(token)}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-10 items-center px-2 text-sm text-ink underline-offset-4 hover:underline"
          >
            {t("open")}
          </Link>
        </div>
      )}

      <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>{t("confirmHeading")}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t("confirmBody")}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setConfirming(false)} variant="tertiary">
                {t("cancel")}
              </Button>
              <Button
                onPress={() => {
                  setConfirming(false);
                  mutate(false);
                }}
                variant="danger"
              >
                {t("turnOff")}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
