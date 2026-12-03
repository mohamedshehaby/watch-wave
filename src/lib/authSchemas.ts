import { z } from "zod";

// The one password rule, shared by sign-up and password reset.
export const passwordSchema = z
  .string()
  .min(8, { message: "Password must be at least 8 characters long" });
