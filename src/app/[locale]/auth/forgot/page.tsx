import React from "react";
import AuthShell from "@/features/auth/AuthShell";
import ForgotPasswordForm from "@/features/auth/ForgotPasswordForm";
import { buildMetadata } from "@/lib/metadata";

export const metadata = buildMetadata({ title: "Forgot password" });

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Forgot password">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
