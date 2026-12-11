"use server";

import bcrypt from "bcrypt";
import { after } from "next/server";
import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import { clearSignInFailures, consumeToken, hashToken, isWellFormedToken } from "@/lib/authTokens";
import { clientIp, logFailure, processPasswordResetRequest, sendVerificationEmail } from "@/lib/authEmails";
import { toLocale } from "@/i18n/href";
import { passwordSchema } from "@/lib/authSchemas";
import db from "@/lib/db";
import type { Unauthenticated } from "@/lib/types";

export interface EmailRequestState {
  sent?: true;
  error?: string;
}

export interface ResetPasswordState {
  done?: true;
  errors: { password?: string[]; _form?: string[] };
}

const emailSchema = z.email({ message: "Email must be a valid email address" });

/**
 * Always answers { sent: true } for a well-formed email. The throttle, the account lookup and the send
 * run in after(), once the response has gone, so neither the answer nor its timing reveals whether
 * the account exists, is OAuth-only, or was throttled.
 */
export async function requestPasswordReset(_prev: EmailRequestState, formData: FormData): Promise<EmailRequestState> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const ip = await clientIp();
  after(() => processPasswordResetRequest(parsed.data, ip));
  return { sent: true };
}

const INVALID_LINK = "This reset link is invalid or has expired. Request a new one.";

export async function resetPassword(_prev: ResetPasswordState, formData: FormData): Promise<ResetPasswordState> {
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
    return { errors: { _form: ["Could not reset your password. Please try again."] } };
  }
  if (!reset) return { errors: { _form: [INVALID_LINK] } };
  // A user locked out by someone else's guessing recovers through the reset. Best effort, after the commit:
  // a failure only leaves the old failures counted until their window ends.
  if (reset.email) await clearSignInFailures(reset.email).catch((err) => logFailure("sign-in counter clear", err));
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
