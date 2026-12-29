"use server";

import { logFailure } from "@/lib/authEmails";
import db from "@/lib/db";
import { verifyUnsubscribe } from "@/lib/unsubscribeLink";

// `status` is a code that UnsubscribeForm words (`account.client.unsubscribe.<code>`).
export interface UnsubscribeState {
  status?: "done" | "invalid" | "failed";
}

/**
 * Turns the new-episode email off for the account a signed link names: the form's hidden `u` (user id) and
 * `s` (signature) fields, checked again here. There is no session; the signature is the proof, and it is
 * good for nothing else. This POST is the only thing that changes the preference: opening the link is a GET
 * that reads and writes nothing, because mail scanners follow links. A valid link always answers `done`,
 * whether the email was on, already off, or the account is gone.
 */
export async function unsubscribeNewEpisodes(_prev: UnsubscribeState, formData: FormData): Promise<UnsubscribeState> {
  const userId = formData.get("u");
  if (!verifyUnsubscribe(userId, formData.get("s"))) return { status: "invalid" };
  try {
    await db.userPreferences.updateMany({ where: { userId, emailNewEpisodes: true }, data: { emailNewEpisodes: false } });
    return { status: "done" };
  } catch (err) {
    logFailure("unsubscribe", err);
    return { status: "failed" };
  }
}
