import CredentialsProvider from "next-auth/providers/credentials";
import GithubProvider from "next-auth/providers/github";
import GoogleProvider from "next-auth/providers/google";
import db from "@/lib/db";
import {findUserByEmail} from "@/lib/auth/findUserByEmail";
import {compare} from "bcrypt";
import {paths} from "@/app/paths";
import {PrismaAdapter} from "@next-auth/prisma-adapter";
import {allowSignIn, clearSignInFailures} from "@/lib/authTokens";
import {clientIp} from "@/lib/authEmails";
import {TOO_MANY_ATTEMPTS} from "@/lib/authSchemas";

import {DefaultSession, NextAuthOptions} from "next-auth";

declare module "next-auth" {
    interface Session {
        // Our User.id, copied from the JWT subject by the session callback.
        user?: DefaultSession["user"] & { id?: string };
        // The JWT's signedInAt claim (seconds; not iat, which next-auth refreshes on every read),
        // compared with User.passwordChangedAt to end sessions after a reset.
        issuedAt?: number;
    }
}

declare module "next-auth/jwt" {
    interface JWT {
        signedInAt?: number;
    }
}

// One error for every credentials failure, so sign-in cannot tell which emails have accounts. An identifier
// (NextAuth carries it as the error string): `LoginForm` shows `auth.client.errors.invalidCredentials`.
export const INVALID_CREDENTIALS = "Invalid email or password";

// bcrypt hash (cost 10, same as sign-up) of a random value nobody knows. Compared against when the
// user is missing or OAuth-only, so a miss costs the same bcrypt time as a wrong password.
const DUMMY_HASH = "$2b$10$AuSB28H7o/NLI4At3GI8W.4isggXO1WsnMjRUxYA.wn5VXhq9jSci";

// Log only name/code: Prisma messages can echo the query, i.e. the email.
function logError(what: string, err: unknown) {
    const {name, code} = (err ?? {}) as { name?: string; code?: string };
    console.error(`${what} failed`, {name, code});
}

export async function authorizeCredentials(credentials: Record<"email" | "password", string> | undefined) {
    if (!credentials?.email || !credentials?.password) {
        throw new Error(INVALID_CREDENTIALS);
    }

    let allowed, user, isCorrectPassword;
    try {
        // Throttle first: a refused attempt costs no lookup and no bcrypt, the same for any email.
        allowed = await allowSignIn(credentials.email, await clientIp());
        if (allowed) {
            // Same resolver as password reset, so both always land on the same account whatever the casing.
            user = await findUserByEmail(credentials.email);
            isCorrectPassword = await compare(credentials.password, user?.hashedPassword ?? DUMMY_HASH);
        }
    } catch (err) {
        // NextAuth copies error.message into the redirect URL, and a Prisma error can name the DB host.
        logError("credentials authorize", err);
        throw new Error(INVALID_CREDENTIALS);
    }

    // Distinct from INVALID_CREDENTIALS so the user knows to wait; it says nothing about whether the
    // account exists, because the per-email counter fills for any typed address.
    if (!allowed) throw new Error(TOO_MANY_ATTEMPTS);

    if (!user?.hashedPassword || !isCorrectPassword) {
        throw new Error(INVALID_CREDENTIALS);
    }

    // Best effort: a failed clear only leaves old failures counted until their window ends.
    await clearSignInFailures(credentials.email).catch((err) => logError("sign-in counter clear", err));

    const {hashedPassword: _, ...safeUser} = user;
    return safeUser;
}

export const authOptions: NextAuthOptions = {
    providers: [GithubProvider({
        clientId: process.env.GITHUB_ID!, clientSecret: process.env.GITHUB_SECRET!,
    }), GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),

        CredentialsProvider({
            id: "credentials", name: "Credentials", credentials: {
                email: {
                    label: "Email", type: "text",
                }, password: {
                    label: "Password", type: "password",
                },
            }, authorize: authorizeCredentials,
        }),], pages: {
        signIn: paths.auth(),
    }, session: {strategy: "jwt"}, secret: process.env.NEXTAUTH_SECRET, adapter: PrismaAdapter(db),
    callbacks: {
        // `iat` cannot date the sign-in: next-auth re-encodes the JWT, with a fresh iat, on every session
        // read. So stamp the sign-in time once; currentUserId/getCurrentUser compare it with passwordChangedAt.
        jwt({token, user}) {
            if (user) token.signedInAt = Math.floor(Date.now() / 1000);
            return token;
        },
        // next-auth v4 sets token.sub = user.id at sign-in for all three providers: credentials returns
        // our row, and with an adapter OAuth's user is the adapter's User row, not the provider profile.
        session({session, token}) {
            if (session.user) session.user.id = token.sub;
            if (typeof token.signedInAt === "number") session.issuedAt = token.signedInAt;
            return session;
        },
    },
};
