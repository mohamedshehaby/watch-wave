"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { AlertDialog, Button, Description, Input, Label, Switch, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import { useShareLink } from "@/features/common/ShareButton";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { localizeHref } from "@/i18n/href";
import { setListSharing } from "@/lib/actions/customLists";

/** The owner's "Share with a link" switch on /lists/[id]: off by default, on shows the public link. */
export default function ShareListControl({
  listId,
  name,
  token: initialToken,
}: {
  listId: string;
  name: string;
  token: string | null;
}) {
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const shareLink = useShareLink();
  const hydrated = useIsHydrated();
  const t = useTranslations("lists.client.share");
  const locale = useLocale();
  const [token, setToken] = useState(initialToken);
  // Adopt the server's token when it changes (router.refresh() after another tab rotated or stopped the
  // link), adjusting state during render rather than remounting, so focus stays. An unchanged prop never
  // overwrites this tab's own answer, which can land before the refresh does.
  const [serverToken, setServerToken] = useState(initialToken);
  // This tab's latest answer, until the server's prop catches up with it. A refresh rendered before that
  // answer (on, off, on again before the first refresh lands) carries an older, dead token: not adopted.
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
  const [confirming, setConfirming] = useState(false);

  const { mutate, isPending, variables } = useMutation({
    mutationFn: (enabled: boolean) => setListSharing({ listId, enabled }),
    onError: () => saveFailedToast(),
    onSuccess: (result) => {
      if ("token" in result) {
        setToken(result.token);
        setAwaiting({ token: result.token });
      }
      // Confirmed: refresh so router-cached pages (the /lists "Shared" chip) are fresh on Back. Signed out or
      // the list is gone: the refreshed page redirects to /auth or 404s, as rename does.
      router.refresh();
    },
  });

  // Moves with the press while the write is pending; settles on what the server answered.
  const shared = isPending ? variables === true : token !== null;
  // window is absent during SSR, so the link is relative until hydrated (no mismatch: see useIsHydrated).
  // The link opens the shared page in the owner's current language (/ar/l/<token> on an Arabic page).
  const url = token && `${hydrated ? window.location.origin : ""}${localizeHref(paths.sharedList(token), locale)}`;

  return (
    <div className="flex max-w-xl flex-col gap-3">
      <Switch
        isSelected={shared}
        // Read-only, not disabled, while a write is pending: keeps focus and still announces the state.
        isReadOnly={isPending}
        onChange={(on) => {
          if (isPending) return;
          if (on) mutate(true);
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
      {shared && url && (
        <div className="flex flex-wrap items-end gap-2">
          <TextField className="w-full max-w-md" isReadOnly value={url}>
            <Label>{t("linkLabel")}</Label>
            <Input dir="ltr" />
          </TextField>
          <Button onPress={() => shareLink(name, url)} variant="secondary">
            {t("copy")}
          </Button>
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
                {t("stop")}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
