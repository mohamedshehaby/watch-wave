"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, FieldError, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { updateName } from "@/lib/actions/account";

function AccountNameForm({ initialName }: { initialName: string }) {
  const [name, setName] = React.useState(initialName);
  const [invalid, setInvalid] = React.useState(false);
  const router = useRouter();
  const t = useTranslations("account.client.name");
  const queryClient = useQueryClient();

  const save = useMutation({
    mutationFn: () => updateName({ name }),
    onSuccess: (result) => {
      if ("error" in result) {
        setInvalid(result.error === "invalid");
        // Signed out meanwhile: the server view redirects to /auth.
        if (result.error === "unauthenticated") router.refresh();
        return;
      }
      setInvalid(false);
      setName(result.name);
      // useCurrentUser caches with staleTime Infinity; without this the navbar keeps the old name.
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      router.refresh();
    },
  });

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="flex items-start gap-3">
        <TextField className="min-w-0 flex-1" isInvalid={invalid} name="name" onChange={setName} value={name}>
          <Label>{t("label")}</Label>
          <Input />
          <FieldError>{t("invalid")}</FieldError>
        </TextField>
        {/* Pushed down by the label's height, so it lines up with the input, not the label. */}
        <Button className="mt-6 shrink-0" isPending={save.isPending} type="submit">
          {t("save")}
        </Button>
      </div>
      {save.isError && (
        <p className="text-sm text-danger" role="alert">
          {t("failed")}
        </p>
      )}
    </form>
  );
}

export default AccountNameForm;
