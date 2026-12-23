// Auth constants with no schema library behind them, so a client component can import one without shipping zod.

// The error sign-in throws when it is rate limited. An identifier, never shown: NextAuth carries it as the
// error string, `LoginForm` matches on it and shows `auth.client.errors.tooManyAttempts`. Thrown for any
// email once its counter is full, whether or not an account exists, so it reveals nothing.
export const TOO_MANY_ATTEMPTS = "Too many attempts. Try again in a few minutes.";

// bcrypt reads only the first 72 bytes of a password and silently ignores the rest.
export const PASSWORD_MAX_BYTES = 72;
