import { headers } from "next/headers";
import { paths } from "@/app/paths";
import { allowAuthEmail, consumeToken, issueToken } from "@/lib/authTokens";
import db from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { siteUrl } from "@/lib/metadata";

// Server-only helpers for the reset and verification emails. Deliberately not a "use server"
// module: these must never be callable from the browser.

// Links always use the configured site origin, never the request's Host header.
const link = (path: string) => `${siteUrl()}${path}`;

// Logs only error name/code: messages can echo the query (the email).
export function logFailure(what: string, err: unknown) {
  const { name, code } = (err ?? {}) as { name?: string; code?: string };
  console.error(`${what} failed`, { name, code });
}

/**
 * The client IP as Vercel reports it (first x-forwarded-for hop), or null when unknown. Trustworthy only
 * while the app is served directly by Vercel, which overwrites the header; behind another proxy the first
 * hop is client-controlled and the per-IP throttle can be dodged (the per-email one still holds).
 */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

/** Runs after the response is sent; whatever happens here is invisible to the requester. */
export async function processPasswordResetRequest(email: string, ip: string | null): Promise<void> {
  try {
    if (!(await allowAuthEmail({ email, ip }))) return;
    // Older accounts stored the email as typed and Postgres @unique is case-sensitive, so case variants can
    // coexist. Pick deterministically: the oldest row with a password, else the oldest row.
    const rows = await db.user.findMany({
      where: { email: { equals: email, mode: "insensitive" } },
      orderBy: { createdAt: "asc" },
      select: { id: true, email: true, hashedPassword: true },
      take: 10,
    });
    const user = rows.find((r) => r.hashedPassword) ?? rows[0];
    if (!user?.email) return;
    if (!user.hashedPassword) {
      await sendEmail({
        to: user.email,
        subject: "Your Watch Wave sign-in",
        text:
          "Someone asked to reset the password for this Watch Wave account. " +
          "This account signs in with GitHub or Google and has no password, so there is nothing to reset. " +
          `Sign in with that provider instead: ${link(paths.auth())}\n\nIf this wasn't you, you can ignore this email.`,
      });
      return;
    }
    const token = await issueToken(user.id, "RESET_PASSWORD");
    await sendEmail({
      to: user.email,
      subject: "Reset your Watch Wave password",
      text:
        `Open this link within 1 hour to choose a new password:\n\n${link(paths.resetPassword(token))}\n\n` +
        "If you didn't ask for this, you can ignore this email; your password stays the same.",
    });
  } catch (err) {
    logFailure("password reset request", err);
  }
}

/** Throttled per email and per IP, like the reset email; runs after the response. */
export async function sendVerificationEmail(userId: string, email: string, ip: string | null): Promise<void> {
  try {
    if (!(await allowAuthEmail({ email, ip }))) return;
    const token = await issueToken(userId, "VERIFY_EMAIL");
    await sendEmail({
      to: email,
      subject: "Verify your Watch Wave email",
      text: `Open this link within 24 hours to verify your email address:\n\n${link(paths.verifyEmail(token))}`,
    });
  } catch (err) {
    logFailure("verification email", err);
  }
}

/** Consumes a verification token and marks the address verified. False for any bad link. */
export async function confirmEmailVerification(token: unknown): Promise<boolean> {
  const userId = await consumeToken(token, "VERIFY_EMAIL");
  if (!userId) return false;
  await db.user.update({ where: { id: userId }, data: { emailVerified: new Date() } });
  return true;
}
