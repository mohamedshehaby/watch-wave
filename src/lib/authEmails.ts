import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import { allowAuthEmail, allowPasswordNotice, consumeToken, issueToken } from "@/lib/authTokens";
import { findUserByEmail } from "@/lib/auth/findUserByEmail";
import db from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { siteUrl } from "@/lib/metadata";
import { localizeHref } from "@/i18n/href";
import { routing, type Locale } from "@/i18n/routing";

// Server-only helpers for the reset and verification emails. Deliberately not a "use server"
// module: these must never be callable from the browser.

// Links always use the configured site origin, never the request's Host header, and open the page
// in the language the visitor was reading (`locale` comes from the action that sends the email).
const link = (path: string, locale: Locale) => `${siteUrl()}${localizeHref(path, locale)}`;

// Subject and body in that same language. The locale is explicit, so this needs no page (it runs in after()).
const emailText = (locale: Locale) => getTranslations({ locale, namespace: "auth.emails" });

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
export async function processPasswordResetRequest(
  email: string,
  ip: string | null,
  locale: Locale = routing.defaultLocale,
): Promise<void> {
  try {
    if (!(await allowAuthEmail({ email, ip }))) return;
    // Same resolver as sign-in, so a reset always changes the password of the account sign-in will use.
    const user = await findUserByEmail(email);
    if (!user?.email) return;
    const t = await emailText(locale);
    if (!user.hashedPassword) {
      await sendEmail({
        to: user.email,
        subject: t("oauth.subject"),
        text: t("oauth.body", { link: link(paths.auth(), locale) }),
      });
      return;
    }
    const token = await issueToken(user.id, "RESET_PASSWORD");
    await sendEmail({
      to: user.email,
      subject: t("reset.subject"),
      text: t("reset.body", { link: link(paths.resetPassword(token), locale) }),
    });
  } catch (err) {
    logFailure("password reset request", err);
  }
}

/** Throttled per email and per IP, like the reset email; runs after the response. */
export async function sendVerificationEmail(
  userId: string,
  email: string,
  ip: string | null,
  locale: Locale = routing.defaultLocale,
): Promise<void> {
  try {
    if (!(await allowAuthEmail({ email, ip }))) return;
    const token = await issueToken(userId, "VERIFY_EMAIL");
    const t = await emailText(locale);
    await sendEmail({
      to: email,
      subject: t("verify.subject"),
      text: t("verify.body", { link: link(paths.verifyEmail(token), locale) }),
    });
  } catch (err) {
    logFailure("verification email", err);
  }
}

/**
 * Tells the owner that the account's password was set, changed or reset, with the way back in if it was not
 * them. Runs after the response (`after()`), never throws, and has its own hourly limit per address.
 */
export async function sendPasswordChangedNotice(
  email: string | null,
  locale: Locale = routing.defaultLocale,
): Promise<void> {
  try {
    if (!email || !(await allowPasswordNotice(email))) return;
    const t = await emailText(locale);
    await sendEmail({
      to: email,
      subject: t("passwordChanged.subject"),
      text: t("passwordChanged.body", { link: link(paths.forgotPassword(), locale) }),
    });
  } catch (err) {
    logFailure("password notice", err);
  }
}

/** Consumes a verification token and marks the address verified. False for any bad link. */
export async function confirmEmailVerification(token: unknown): Promise<boolean> {
  const userId = await consumeToken(token, "VERIFY_EMAIL");
  if (!userId) return false;
  await db.user.update({ where: { id: userId }, data: { emailVerified: new Date() } });
  return true;
}
