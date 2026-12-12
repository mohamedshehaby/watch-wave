import { z } from "zod";

// Validation answers codes, not sentences: the forms show `auth.client.errors.<code>` in the page's language.

// The one password rule, shared by sign-up and password reset.
export const passwordSchema = z
  .string()
  .min(8, { message: "passwordTooShort" });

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

// The error sign-in throws when it is rate limited. An identifier, never shown: NextAuth carries it as the
// error string, `LoginForm` matches on it and shows `auth.client.errors.tooManyAttempts`. Thrown for any
// email once its counter is full, whether or not an account exists, so it reveals nothing.
export const TOO_MANY_ATTEMPTS = "Too many attempts. Try again in a few minutes.";
