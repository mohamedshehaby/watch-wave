"use client";
import React from "react";
import { FieldError, Input, Label, TextField } from "@heroui/react";

type LabeledTextFieldProps = Omit<
  React.ComponentProps<typeof Input>,
  "className" | "placeholder" | "variant"
> & {
  label: string;
  isInvalid?: boolean;
  errorMessage?: string;
};

/**
 * NextUI v2's `Input` bundled a label that floated inside the field. HeroUI v3
 * splits that into TextField/Label/Input/FieldError, so the floating-label
 * chrome (56px field, label at rest centred, lifted once filled or focused)
 * lives here and is shared by both auth forms.
 *
 * The blank placeholder is what lets `:placeholder-shown` drive the "filled"
 * state without controlling the value.
 */
function LabeledTextField({
  label,
  isInvalid,
  errorMessage,
  required,
  defaultValue,
  ...inputProps
}: LabeledTextFieldProps) {
  // Emails and passwords are typed left to right in any language; on an Arabic page the text still
  // sits under the label, at the right. The name field follows the page.
  const isLatin = inputProps.type === "email" || inputProps.type === "password";
  return (
    <TextField
      className="group flex w-full flex-col gap-0"
      isInvalid={isInvalid}
      // "aria", not the default "native": native turns isInvalid into a custom validity ("Invalid value.")
      // that the browser enforces before submitting, so one server-side field error locked the form for good.
      validationBehavior="aria"
      isRequired={required}
      // On the field, not the input: React Aria controls the input and restores this value on a form reset.
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
    >
      {/* Light only: the field fill is about 1.04:1 on the auth card, so an inner hairline (about 3.4:1) marks its edge. */}
      <div className="group/field relative inline-flex h-14 w-full flex-col items-start justify-center gap-0 rounded-[12px] bg-surface-secondary px-3 py-2 shadow-xs in-[.light]:inset-ring-1 in-[.light]:inset-ring-ink/50 transition-colors duration-150 group-data-[invalid=true]:bg-field-invalid group-data-[invalid=true]:outline-1 group-data-[invalid=true]:outline-danger has-[input:focus-visible]:z-10 has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-focus has-[input:focus-visible]:ring-offset-2 has-[input:focus-visible]:ring-offset-background motion-reduce:transition-none">
        <Label className="pointer-events-none absolute z-10 block max-w-full origin-top-left rtl:origin-top-right overflow-hidden pe-2 text-sm font-normal text-ellipsis whitespace-nowrap text-muted group-data-[invalid=true]:text-danger! transition-[transform,color] duration-200 ease-out after:hidden group-has-[input:focus]/field:-translate-y-[11px] group-has-[input:focus]/field:scale-[0.85] group-has-[input:focus]/field:text-ink-300 group-has-[input:not(:placeholder-shown)]/field:-translate-y-[11px] group-has-[input:not(:placeholder-shown)]/field:scale-[0.85] group-has-[input:not(:placeholder-shown)]/field:text-ink-300 motion-reduce:transition-none">
          {label}
        </Label>
        <div className="box-border inline-flex h-full w-full items-end pb-0.5">
          <Input
            {...inputProps}
            placeholder=" "
            dir={isLatin ? "ltr" : undefined}
            className="rtl:text-right h-5 min-h-0 w-full rounded-none border-0 bg-transparent p-0 text-sm leading-5 font-normal text-ink shadow-none outline-none placeholder:text-transparent focus:ring-0 focus-visible:ring-0 data-[invalid=true]:bg-transparent data-[invalid=true]:outline-none"
          />
        </div>
      </div>
      <FieldError>{errorMessage}</FieldError>
    </TextField>
  );
}

export default LabeledTextField;
