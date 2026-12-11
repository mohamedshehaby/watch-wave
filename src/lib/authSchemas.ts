import { z } from "zod";

// The one password rule, shared by sign-up and password reset.
export const passwordSchema = z
  .string()
  .min(8, { message: "Password must be at least 8 characters long" });

// The one name rule, shared by sign-up and the account page. Any non-blank name: people are called "Ada" and "Li".
// NUL is stripped first: Postgres text refuses it, and the write would throw.
export const nameSchema = z
  .string()
  .transform((s) => s.replaceAll("\0", "").trim())
  .pipe(
    z
      .string()
      .min(1, { message: "Enter your name" })
      .max(50, { message: "Name must be at most 50 characters long" }),
  );

// Shown when sign-in or sign-up is rate limited. Client-safe, so the forms can match on it. Returned for
// any email once its counter is full, whether or not an account exists, so it reveals nothing.
export const TOO_MANY_ATTEMPTS = "Too many attempts. Try again in a few minutes.";
