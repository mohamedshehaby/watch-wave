import { createHmac, timingSafeEqual } from "node:crypto";
import { isWellFormedToken } from "@/lib/authTokens";

// The unsubscribe link of the new-episode email: the user's id and a signature over it, so the page works
// without signing in and nothing has to be stored. The signature is good for one thing only, turning that
// email off (the purpose is part of what is signed), and it does not expire: a link in an old email keeps
// working. Changing NEXTAUTH_SECRET makes every link already sent invalid; the switch in the account
// page's preferences still works.

const PURPOSE = "new-episode-email-unsubscribe";

/** A Prisma cuid, loosely: enough to keep anything else out of the signature and out of a query. */
const USER_ID = /^[a-z0-9]{1,64}$/;

/** HMAC-SHA256 over the purpose and the id, base64url (43 characters); null when there is no secret to sign with. */
export function unsubscribeSignature(userId: string): string | null {
  // An empty secret counts as none: createHmac accepts an empty key, and anyone could then sign a link.
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) return null;
  return createHmac("sha256", secret).update(`${PURPOSE}:${userId}`).digest("base64url");
}

/** Whether `signature` is this server's signature for `userId`. False for anything malformed, and with no secret. */
export function verifyUnsubscribe(userId: unknown, signature: unknown): userId is string {
  if (typeof userId !== "string" || !USER_ID.test(userId) || !isWellFormedToken(signature)) return false;
  const expected = unsubscribeSignature(userId);
  // Both are 43 ASCII characters here (isWellFormedToken), so the buffers have one length, which timingSafeEqual needs.
  return expected !== null && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
