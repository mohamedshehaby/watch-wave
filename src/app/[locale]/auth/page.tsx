import AuthForm from "@/features/auth/AuthForm";

function AuthPage() {
  return (
    <div className="relative w-full min-h-screen ">
      <div className=" absolute w-full h-full bg-black lg:bg-black/50 inset-0" />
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
