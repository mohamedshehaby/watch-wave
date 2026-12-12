import { setRequestLocale } from "next-intl/server";
import AuthForm from "@/features/auth/AuthForm";
import { toLocale } from "@/i18n/href";

async function AuthPage({ params }: PageProps<"/[locale]/auth">) {
  // A static page: next-intl needs the locale set here to prerender it.
  setRequestLocale(toLocale((await params).locale));
  return (
    <div className="relative w-full min-h-screen ">
      <div className=" absolute w-full h-full bg-background lg:bg-background/50 inset-0" />
      <div className="relative flex justify-center">
        {/* The width lives here, not in AuthForm: inside AuthModal a fractional width shrank the form to a sliver. */}
        <div className="w-full sm:w-3/5 lg:w-2/5 lg:max-w-md">
          <AuthForm />
        </div>
      </div>
    </div>
  );
}

export default AuthPage;
