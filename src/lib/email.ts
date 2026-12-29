// Resend's shared test sender: delivers only to the Resend account owner's inbox until EMAIL_FROM names a verified domain.
export const DEFAULT_EMAIL_FROM = "Watch Wave <onboarding@resend.dev>";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Extra message headers (Resend's `headers` field), e.g. List-Unsubscribe. Left out of the request when absent. */
  headers?: Record<string, string>;
}

/**
 * Sends through Resend's HTTPS API with plain fetch. Never throws and never logs the
 * recipient or body (the body carries a token): callers run it after the response is sent.
 */
export async function sendEmail({ to, subject, text, headers }: EmailMessage): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info("email not sent: RESEND_API_KEY unset");
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || DEFAULT_EMAIL_FROM, to: [to], subject, text, headers }),
    });
    if (!res.ok) console.error("email send failed", { status: res.status });
    return res.ok;
  } catch (err) {
    console.error("email send failed", { name: (err as { name?: string })?.name });
    return false;
  }
}
