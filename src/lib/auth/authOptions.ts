import CredentialsProvider from "next-auth/providers/credentials";
import GithubProvider from "next-auth/providers/github";
import GoogleProvider from "next-auth/providers/google";
import db from "@/lib/db";
import {compare} from "bcrypt";
import {paths} from "@/app/paths";
import {PrismaAdapter} from "@next-auth/prisma-adapter";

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

// One message for every credentials failure, so sign-in cannot tell which emails have accounts.
export const INVALID_CREDENTIALS = "Invalid email or password";

// bcrypt hash (cost 10, same as sign-up) of a random value nobody knows. Compared against when the
// user is missing or OAuth-only, so a miss costs the same bcrypt time as a wrong password.
const DUMMY_HASH = "$2b$10$AuSB28H7o/NLI4At3GI8W.4isggXO1WsnMjRUxYA.wn5VXhq9jSci";

export async function authorizeCredentials(credentials: Record<"email" | "password", string> | undefined) {
    if (!credentials?.email || !credentials?.password) {
        throw new Error(INVALID_CREDENTIALS);
    }

    // New accounts store the email trimmed and lowercased; older ones as typed. Look the normalised form up
    // and, only for input that differs from it, the exact typed form too (legacy mixed-case rows). Both run
    // whenever the input differs, so timing does not depend on which row exists.
    const typed = credentials.email;
    const normalised = typed.trim().toLowerCase();
    const select = {id: true, name: true, email: true, image: true, hashedPassword: true};
    let user, isCorrectPassword;
    try {
        const [byNormalised, byTyped] = await Promise.all([
            db.user.findUnique({where: {email: normalised}, select}),
            typed === normalised ? null : db.user.findUnique({where: {email: typed}, select}),
        ]);
        user = byNormalised ?? byTyped;
        isCorrectPassword = await compare(credentials.password, user?.hashedPassword ?? DUMMY_HASH);
    } catch (err) {
        // NextAuth copies error.message into the redirect URL, and a Prisma error can name the DB host.
        // Log only name/code: Prisma messages can echo the query, i.e. the email.
        const {name, code} = (err ?? {}) as { name?: string; code?: string };
        console.error("credentials authorize failed", {name, code});
        throw new Error(INVALID_CREDENTIALS);
    }

    if (!user?.hashedPassword || !isCorrectPassword) {
        throw new Error(INVALID_CREDENTIALS);
    }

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
