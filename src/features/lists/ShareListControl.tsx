"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { AlertDialog, Button, Description, Input, Label, Switch, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import { useShareLink } from "@/features/common/ShareButton";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { useIsHydrated } from "@/hooks/useIsHydrated";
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
  const [token, setToken] = useState(initialToken);
  // Adopt the server's token when it changes (router.refresh() after another tab rotated or stopped the
  // link), adjusting state during render rather than remounting, so focus stays. An unchanged prop never
  // overwrites this tab's own answer, which can land before the refresh does.
  const [serverToken, setServerToken] = useState(initialToken);
  if (initialToken !== serverToken) {
    setServerToken(initialToken);
    setToken(initialToken);
  }
  const [confirming, setConfirming] = useState(false);

  const { mutate, isPending, variables } = useMutation({
    mutationFn: (enabled: boolean) => setListSharing({ listId, enabled }),
    onError: () => saveFailedToast(),
    onSuccess: (result) => {
      if ("token" in result) setToken(result.token);
      // Confirmed: refresh so router-cached pages (the /lists "Shared" chip) are fresh on Back. Signed out or
      // the list is gone: the refreshed page redirects to /auth or 404s, as rename does.
      router.refresh();
    },
  });

  // Moves with the press while the write is pending; settles on what the server answered.
  const shared = isPending ? variables === true : token !== null;
  // window is absent during SSR, so the link is relative until hydrated (no mismatch: see useIsHydrated).
  const url = token && `${hydrated ? window.location.origin : ""}${paths.sharedList(token)}`;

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
          Share with a link
        </Switch.Content>
        <Description>
          Anyone with the link can view this list. They can&apos;t edit it or see anything else in your library.
        </Description>
      </Switch>
      {shared && url && (
        <div className="flex flex-wrap items-end gap-2">
          <TextField className="w-full max-w-md" isReadOnly value={url}>
            <Label>Share link</Label>
            <Input />
          </TextField>
          <Button onPress={() => shareLink(name, url)} variant="secondary">
            Copy link
          </Button>
        </div>
      )}

      <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>Stop sharing?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>The current link stops working and won&apos;t come back.</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setConfirming(false)} variant="tertiary">
                Cancel
              </Button>
              <Button
                onPress={() => {
                  setConfirming(false);
                  mutate(false);
                }}
                variant="danger"
              >
                Stop sharing
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
