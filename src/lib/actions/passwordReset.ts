"use server";

import bcrypt from "bcrypt";
import { after } from "next/server";
import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import { clearSignInFailures, consumeToken, hashToken, isWellFormedToken } from "@/lib/authTokens";
import { clientIp, logFailure, processPasswordResetRequest, sendPasswordChangedNotice, sendVerificationEmail } from "@/lib/authEmails";
import { toLocale } from "@/i18n/href";
import { passwordSchema } from "@/lib/authSchemas";
import db from "@/lib/db";
import type { Unauthenticated } from "@/lib/types";

// Errors are codes (`auth.client.errors.<code>`; `failed` is `resetFailed`), translated by the forms.
export interface EmailRequestState {
  sent?: true;
  error?: string;
}

export interface ResetPasswordState {
  done?: true;
  errors: { password?: string[]; _form?: string[] };
}

const emailSchema = z.email({ message: "emailInvalid" });

/**
 * Always answers { sent: true } for a well-formed email. The throttle, the account lookup and the send
 * run in after(), once the response has gone, so neither the answer nor its timing reveals whether
 * the account exists, is OAuth-only, or was throttled. The form's hidden `locale` field is the page's
 * language: it only picks the email's language, and is read before after(). It is a form field, not an
 * argument, so the form can hand `useActionState` this action itself and still post before hydration.
 */
export async function requestPasswordReset(_prev: EmailRequestState, formData: FormData): Promise<EmailRequestState> {
  const emailLocale = toLocale(formData.get("locale"));
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const ip = await clientIp();
  after(() => processPasswordResetRequest(parsed.data, ip, emailLocale));
  return { sent: true };
}

const INVALID_LINK = "invalidLink";

export async function resetPassword(_prev: ResetPasswordState, formData: FormData): Promise<ResetPasswordState> {
  // The form's hidden `locale` field, as in requestPasswordReset: the language of the notice email.
  const emailLocale = toLocale(formData.get("locale"));
  const password = passwordSchema.safeParse(formData.get("password"));
  if (!password.success) return { errors: { password: password.error.issues.map((i) => i.message) } };

  const token = formData.get("token");
  if (!isWellFormedToken(token)) return { errors: { _form: [INVALID_LINK] } };
  // Cheap existence check before the deliberately slow bcrypt hash.
  const known = await db.authToken.findUnique({ where: { tokenHash: hashToken(token) }, select: { id: true } });
  if (!known) return { errors: { _form: [INVALID_LINK] } };

  const hashedPassword = await bcrypt.hash(password.data, 10);
  const now = new Date();
  let reset: { email: string | null } | null;
  try {
    // Consume and write in one transaction: if the write fails, the link stays usable.
    reset = await db.$transaction(async (tx) => {
      const userId = await consumeToken(token, "RESET_PASSWORD", tx);
      if (!userId) return null;
      // passwordChangedAt ends every session signed in before now (see currentUserId).
      const user = await tx.user.update({
        where: { id: userId },
        data: { hashedPassword, passwordChangedAt: now },
        select: { email: true },
      });
      // Opening the emailed link proves the inbox, so a reset also verifies.
      await tx.user.updateMany({ where: { id: userId, emailVerified: null }, data: { emailVerified: now } });
      await tx.authToken.deleteMany({ where: { userId, purpose: "RESET_PASSWORD" } });
      return user;
    });
  } catch (err) {
    logFailure("password reset", err);
    return { errors: { _form: ["failed"] } };
  }
  if (!reset) return { errors: { _form: [INVALID_LINK] } };
  // A user locked out by someone else's guessing recovers through the reset. Best effort, after the commit:
  // a failure only leaves the old failures counted until their window ends.
  if (reset.email) await clearSignInFailures(reset.email).catch((err) => logFailure("sign-in counter clear", err));
  const { email } = reset;
  after(() => sendPasswordChangedNotice(email, emailLocale));
  return { done: true, errors: {} };
}

/**
 * `locale` is the page's (`useLocale()`): an action has no page, so the client says which language
 * the email's link should open. It is client input: `toLocale` turns anything unknown into English.
 */
export async function resendVerification(locale: unknown): Promise<{ sent: true } | Unauthenticated> {
  const emailLocale = toLocale(locale);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  const ip = await clientIp();
  after(async () => {
    try {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { email: true, hashedPassword: true, emailVerified: true },
      });
      if (!user?.email || !user.hashedPassword || user.emailVerified) return;
      await sendVerificationEmail(userId, user.email, ip, emailLocale);
    } catch (err) {
      logFailure("resend verification", err);
    }
  });
  return { sent: true };
}
