"use server";

import { z } from "zod";
import db from "@/lib/db";
import bcrypt from "bcrypt";
import { after } from "next/server";
import { nameSchema, passwordSchema } from "@/lib/authSchemas";
import { allowSignUp } from "@/lib/authTokens";
import { clientIp, logFailure, sendVerificationEmail } from "@/lib/authEmails";
import { findUserByEmail } from "@/lib/auth/findUserByEmail";
import { toLocale } from "@/i18n/href";

/** Errors are codes (`auth.client.errors.<code>`; `failed` is `signUpFailed`), translated by the form. */
export interface CreateAccountFormState {
  errors: {
    name?: string[];
    email?: string[];
    password?: string[];
    _form?: string[];
  };
  success?: true;
}

const createAccountSchema = z.object({
  name: nameSchema,
  // Stored trimmed and lowercased, so new accounts cannot collide by case.
  email: z.string().trim().toLowerCase().pipe(z.email({ message: "emailInvalid" })),
  password: passwordSchema,
});

/**
 * `locale` is the page's language, passed by the form: an action has no page. It only picks the language
 * of the verification email and its link; `toLocale` turns anything unknown into English.
 */
export async function createAccount(
  formState: CreateAccountFormState,
  formData: FormData,
  locale?: unknown,
): Promise<CreateAccountFormState> {
  const emailLocale = toLocale(locale);
  const { name, email, password } = Object.fromEntries(formData.entries());

  const result = createAccountSchema.safeParse({ name, email, password });

  if (!result.success) {
    return {
      errors: result.error.flatten().fieldErrors,
    };
  }

  // Per-IP throttle before the lookup: `emailExists` is an existence oracle, and this caps it.
  const ip = await clientIp();
  let allowed: boolean;
  try {
    allowed = await allowSignUp(ip);
  } catch (err) {
    // Fail closed: no throttle, no oracle.
    logFailure("sign-up throttle", err);
    return { errors: { _form: ["failed"] } };
  }
  if (!allowed) {
    return { errors: { _form: ["tooManyAttempts"] } };
  }

  try {
    // Case-insensitive, via the resolver sign-in uses: older accounts were stored as typed.
    if (await findUserByEmail(result.data.email)) {
      return { errors: { _form: ["emailExists"] } };
    }
    const hashedPassword = await bcrypt.hash(result.data.password, 10);
    // emailVerified stays null until the emailed link is opened (soft gate: sign-in is never blocked).
    const user = await db.user.create({
      data: {
        email: result.data.email,
        name: result.data.name,
        hashedPassword,
        image: "",
      },
    });
    // Throttled per email and per IP inside sendVerificationEmail.
    after(() => sendVerificationEmail(user.id, result.data.email, ip, emailLocale));
  } catch (err) {
    // Never echo the raw error: a Prisma unique-constraint message would name the field and value.
    // Logged by name and code only, so a failing database shows up in the server log.
    logFailure("sign-up", err);
    return { errors: { _form: ["failed"] } };
  }

  return { errors: {}, success: true };
}
