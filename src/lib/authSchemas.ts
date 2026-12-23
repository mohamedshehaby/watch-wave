import { z } from "zod";
import { PASSWORD_MAX_BYTES } from "@/lib/authCodes";

export { PASSWORD_MAX_BYTES, TOO_MANY_ATTEMPTS } from "@/lib/authCodes";

// Validation answers codes, not sentences: the forms show `auth.client.errors.<code>` in the page's language.

// The one rule for a NEW password: sign-up, reset, and the account page's set and change (its "new" field).
// Never apply it to sign-in or to a "current password" field: accounts made before the maximum existed may
// hold a longer password, and bcrypt still accepts it (by its first 72 bytes).
// The maximum is in UTF-8 bytes, not characters: 72 Latin letters, 36 Arabic ones.
export const passwordSchema = z
  .string()
  .min(8, { message: "passwordTooShort" })
  .refine((s) => new TextEncoder().encode(s).length <= PASSWORD_MAX_BYTES, { message: "passwordTooLong" });

/** The code for a refused new password; anything that is not a string counts as too short. */
export const newPasswordError = (error: z.ZodError): "passwordTooShort" | "passwordTooLong" =>
  error.issues[0]?.message === "passwordTooLong" ? "passwordTooLong" : "passwordTooShort";

// The one name rule, shared by sign-up and the account page. Any non-blank name: people are called "Ada" and "Li".
// NUL is stripped first: Postgres text refuses it, and the write would throw.
export const nameSchema = z
  .string()
  .transform((s) => s.replaceAll("\0", "").trim())
  .pipe(
    z
      .string()
      .min(1, { message: "nameTooShort" })
      .max(50, { message: "nameTooLong" }),
  );
