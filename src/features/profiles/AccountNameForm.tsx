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
      className="flex items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <TextField
        className="w-full max-w-sm"
        isInvalid={invalid}
        name="name"
        onChange={setName}
        value={name}
      >
        <Label>{t("label")}</Label>
        <Input />
        <FieldError>{t("invalid")}</FieldError>
      </TextField>
      <Button isPending={save.isPending} type="submit">
        {t("save")}
      </Button>
      {save.isError && (
        <p className="text-sm text-danger" role="alert">
          {t("failed")}
        </p>
      )}
    </form>
  );
}

export default AccountNameForm;
