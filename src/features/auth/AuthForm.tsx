"use client";
import React, { useState } from "react";
import { useTranslations } from "next-intl";
import LoginForm from "@/features/auth/LoginForm";
import CreateAccountForm from "@/features/auth/CreateAccountForm";

// The title of /auth; inside AuthModal the host page already has its own h1.
function AuthForm({ titleAs: Title = "h1" }: { titleAs?: "h1" | "h2" }) {
  const [isLogin, setIsLogin] = useState(true);
  const t = useTranslations("auth.client");

  return (
    <div className="bg-background/70 px-16 py-16 mt-2 w-full rounded-md">
      <Title className="text-ink text-4xl mb-8 font-semibold">
        {isLogin ? t("signIn") : t("createAccount")}
      </Title>
      {isLogin ? <LoginForm /> : <CreateAccountForm />}
      <div className="flex flex-col gap-1 items-center mt-12 ">
        <p className="text-sm text-ink-faint">
          {isLogin ? t("firstTime") : t("haveAccount")}
        </p>
        <button
          className="hover:underline cursor-pointer"
          onClick={() => {
            setIsLogin(!isLogin);
          }}
        >
          {isLogin ? t("createAccount") : t("signIn")}
        </button>
      </div>
    </div>
  );
}

export default AuthForm;
