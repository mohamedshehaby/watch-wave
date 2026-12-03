"use server";

import bcrypt from "bcrypt";
import { after } from "next/server";
import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import { allowAuthEmail, consumeToken, isWellFormedToken } from "@/lib/authTokens";
import { clientIp, logFailure, processPasswordResetRequest, sendVerificationEmail } from "@/lib/authEmails";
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

  if (!isWellFormedToken(formData.get("token"))) return { errors: { _form: [INVALID_LINK] } };
  // Hash before consuming, so a hashing failure cannot burn the link.
  const hashedPassword = await bcrypt.hash(password.data, 10);
  const userId = await consumeToken(formData.get("token"), "RESET_PASSWORD");
  if (!userId) return { errors: { _form: [INVALID_LINK] } };

  const now = new Date();
  try {
    await db.$transaction([
      // passwordChangedAt ends every session signed in before now (see currentUserId).
      db.user.update({ where: { id: userId }, data: { hashedPassword, passwordChangedAt: now } }),
      // Opening the emailed link proves the inbox, so a reset also verifies.
      db.user.updateMany({ where: { id: userId, emailVerified: null }, data: { emailVerified: now } }),
      db.authToken.deleteMany({ where: { userId, purpose: "RESET_PASSWORD" } }),
    ]);
  } catch (err) {
    logFailure("password reset", err);
    return { errors: { _form: ["Could not reset your password. Please try again."] } };
  }
  return { done: true, errors: {} };
}

export async function resendVerification(): Promise<{ sent: true } | Unauthenticated> {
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
      if (!(await allowAuthEmail({ email: user.email, ip }))) return;
      await sendVerificationEmail(userId, user.email);
    } catch (err) {
      logFailure("resend verification", err);
    }
  });
  return { sent: true };
}
