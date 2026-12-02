import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/authOptions";
import db from "@/lib/db";

export async function currentUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const user = await db.user.findUnique({
    where: { email: session.user.email },
    select: { id: true },
  });
  return user?.id ?? null;
}
