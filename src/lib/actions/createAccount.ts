"use server";

import { z } from "zod";
import db from "@/lib/db";
import bcrypt from "bcrypt";
import { after } from "next/server";
import { passwordSchema, TOO_MANY_ATTEMPTS } from "@/lib/authSchemas";
import { allowSignUp } from "@/lib/authTokens";
import { clientIp, logFailure, sendVerificationEmail } from "@/lib/authEmails";
import { findUserByEmail } from "@/lib/auth/findUserByEmail";

export interface CreateAccountFormState {
  errors: {
    name?: string[];
    email?: string[];
    password?: string[];
    _form?: string[];
  };
  success?: true;
}

const createAccountSchema = z.object({
  name: z
    .string()
    .min(8, { message: "Name must be at least 8 characters long" }),
  // Stored trimmed and lowercased, so new accounts cannot collide by case.
  email: z.string().trim().toLowerCase().pipe(z.email({ message: "Email must be a valid email address" })),
  password: passwordSchema,
});

export async function createAccount(
  formState: CreateAccountFormState,
  formData: FormData,
): Promise<CreateAccountFormState> {
  const { name, email, password } = Object.fromEntries(formData.entries());

  const result = createAccountSchema.safeParse({ name, email, password });

  if (!result.success) {
    return {
      errors: result.error.flatten().fieldErrors,
    };
  }

  // Per-IP throttle before the lookup: "Email already exists" is an existence oracle, and this caps it.
  const ip = await clientIp();
  let allowed: boolean;
  try {
    allowed = await allowSignUp(ip);
  } catch (err) {
    // Fail closed: no throttle, no oracle.
    logFailure("sign-up throttle", err);
    return { errors: { _form: ["Could not create account. Please try again."] } };
  }
  if (!allowed) {
    return { errors: { _form: [TOO_MANY_ATTEMPTS] } };
  }

  // Case-insensitive, via the resolver sign-in uses: older accounts were stored as typed.
  const existingUser = await findUserByEmail(result.data.email);

  if (existingUser) {
    return {
      errors: {
        _form: ["Email already exists"],
      },
    };
  }

  try {
    const hashedPassword = await bcrypt.hash(result.data.password, 10);
    // emailVerified stays null until the emailed link is opened (soft gate: sign-in is never blocked).
    const user = await db.user.create({
      data: {
        email: result.data.email,
        name: result.data.name,
        hashedPassword,
        image: "",
      },
    });
    // Throttled per email and per IP inside sendVerificationEmail.
    after(() => sendVerificationEmail(user.id, result.data.email, ip));
  } catch {
    // Never echo the raw error: a Prisma unique-constraint message would name the field and value.
    return {
      errors: {
        _form: ["Could not create account. Please try again."],
      },
    };
  }

  return { errors: {}, success: true };
}
