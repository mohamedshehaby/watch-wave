import React from "react";
import { Button, Spinner } from "@heroui/react";

import { useFormStatus } from "react-dom";

/** Matches the v2 `color="primary" variant="shadow" size="lg"` button. */
export const PRIMARY_SUBMIT_BUTTON_CLASSES =
  "h-12 w-full min-w-24 gap-3 rounded-[14px] px-6 text-base font-normal subpixel-antialiased shadow-lg shadow-accent/40 md:h-12";

function FormSubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();

  return (
    <Button
      isPending={pending}
      type="submit"
      variant="primary"
      size="lg"
      className={PRIMARY_SUBMIT_BUTTON_CLASSES}
    >
      {({ isPending }) => (
        <>
          {isPending && <Spinner color="current" size="sm" />}
          {children}
        </>
      )}
    </Button>
  );
}

export default FormSubmitButton;
