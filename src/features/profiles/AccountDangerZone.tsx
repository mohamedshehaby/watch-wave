"use client";
import React from "react";
import { signOut } from "next-auth/react";
import { AlertDialog, Button, Input, Label, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import { deleteAccount } from "@/lib/actions/account";

function AccountDangerZone({ email }: { email: string }) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [mismatch, setMismatch] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  async function confirm() {
    setPending(true);
    try {
      const result = await deleteAccount({ confirmEmail: typed });
      if ("ok" in result) {
        // The JWT cookie outlives the deleted row, so end the session too.
        await signOut({ callbackUrl: paths.home() });
        return;
      }
      setMismatch(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex gap-3">
      <Button
        onPress={() => void signOut({ callbackUrl: paths.home() })}
        variant="secondary"
      >
        Sign out
      </Button>
      <Button onPress={() => setIsOpen(true)} variant="danger">
        Delete account
      </Button>

      <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={setIsOpen}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>Delete account?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p className="mb-4">
                This permanently deletes your account and your library. It
                cannot be undone.
              </p>
              <TextField
                isInvalid={mismatch}
                onChange={(v) => {
                  setTyped(v);
                  setMismatch(false);
                }}
                value={typed}
              >
                <Label>Type your email to confirm</Label>
                <Input />
              </TextField>
              {mismatch && (
                <p className="mt-2 text-sm text-danger" role="alert">
                  That email does not match this account.
                </p>
              )}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setIsOpen(false)} variant="tertiary">
                Cancel
              </Button>
              <Button
                isDisabled={!matches}
                isPending={pending}
                onPress={() => void confirm()}
                variant="danger"
              >
                Delete account
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}

export default AccountDangerZone;
