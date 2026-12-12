import React from "react";
import { Button, Spinner } from "@heroui/react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { SubmitHandler, useForm } from "react-hook-form";
import { signIn } from "next-auth/react";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { useLocale, useTranslations } from "next-intl";
import { localizeHref } from "@/i18n/href";
import { FaGithub } from "react-icons/fa6";
import { useMutation } from "@tanstack/react-query";
import LabeledTextField from "@/features/auth/LabeledTextField";
import { PRIMARY_SUBMIT_BUTTON_CLASSES } from "@/features/auth/FormSubmitButton";
import { TOO_MANY_ATTEMPTS } from "@/lib/authSchemas";
import { useAuthError } from "@/features/auth/useAuthError";

// Messages are codes: the form shows `auth.client.errors.<code>`.

const LoginSchema = z.object({
  email: z.email({ message: "emailInvalid" }),
  password: z
    .string()
    .min(8, { message: "passwordTooShort" }),
});

type LoginSchemaType = z.infer<typeof LoginSchema>;

function LoginForm() {
  const locale = useLocale();
  const t = useTranslations("auth.client");
  const tA11y = useTranslations("common.a11y");
  const errorText = useAuthError();
  const {
    isPending,
    data: result,
    mutate: login,
  } = useMutation({
    mutationFn: async ({ email, password }: LoginSchemaType) => {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      }).catch(() => null);

      // The request never completed (offline, a 5xx with no JSON): not a wrong password, so do not say so.
      if (!result) return { error: "unreachable" };
      if (result.error) {
        // Rate limited (says nothing about existence), else one message whatever the server said.
        return { error: result.error === TOO_MANY_ATTEMPTS ? "tooManyAttempts" : "invalidCredentials" };
      }
      // Full load, not router.push: useCurrentUser caches the signed-out user with staleTime Infinity.
      window.location.assign(localizeHref(paths.home(), locale));
      return { error: undefined };
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginSchemaType>({ resolver: zodResolver(LoginSchema) });

  const handleLogin: SubmitHandler<LoginSchemaType> = (data) => {
    void login(data);
  };

  return (
    <>
      <form
        className="flex flex-col gap-4"
        onSubmit={handleSubmit(handleLogin)}
      >
        <LabeledTextField
          {...register("email")}
          label={t("fields.email")}
          type="email"
          required
          isInvalid={!!errors.email}
          errorMessage={errorText(errors.email?.message)}
        />
        <LabeledTextField
          {...register("password")}
          label={t("fields.password")}
          type="password"
          required
          isInvalid={!!errors.password}
          errorMessage={errorText(errors.password?.message)}
        />
        <Link className="-mt-2 self-end text-sm text-neutral-400 hover:underline" href={paths.forgotPassword()}>
          {t("login.forgot")}
        </Link>

        <p role="alert" className="text-danger">{errorText(result?.error)}</p>

        <Button
          isPending={isPending}
          type="submit"
          variant="primary"
          size="lg"
          className={PRIMARY_SUBMIT_BUTTON_CLASSES}
        >
          {({ isPending: isSubmitting }) => (
            <>
              {isSubmitting && <Spinner color="current" size="sm" aria-label={tA11y("loading")} />}
              {t("login.submit")}
            </>
          )}
        </Button>
      </form>

      <div className={"flex flex-col items-center gap-4 mt-8 justify-center"}>
        <Button
          onPress={() => {
            void signIn("github", {
              callbackUrl: localizeHref(paths.home(), locale),
            });
          }}
          fullWidth
          variant="tertiary"
          className="h-10 w-full gap-2 rounded-[12px] bg-default/40 px-4 text-sm font-normal subpixel-antialiased text-[#e4e4e7] shadow-none md:h-10"
        >
          <FaGithub className="mx-0 my-0 size-6" size={24} />
          {t("login.github")}
        </Button>

        {/*<Button*/}
        {/*  onPress={() => {*/}
        {/*    void signIn("google", {*/}
        {/*      callbackUrl: paths.home(),*/}
        {/*    });*/}
        {/*  }}*/}
        {/*  fullWidth*/}
        {/*  variant={"tertiary"}*/}
        {/*>*/}
        {/*  <FcGoogle size={24} />*/}
        {/*  Sign in with Google*/}
        {/*</Button>*/}

        {/*<Button*/}
        {/*  onPress={() => {*/}
        {/*    void signOut({*/}
        {/*      callbackUrl: paths.home(),*/}
        {/*    });*/}
        {/*  }}*/}
        {/*  fullWidth*/}
        {/*  variant={"tertiary"}*/}
        {/*>*/}
        {/*  Sign out*/}
        {/*</Button>*/}
      </div>
    </>
  );
}

export default LoginForm;
