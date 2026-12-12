import React from "react";

/** The /auth page's backdrop and card, for the forgot, reset and verify pages. */
function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="relative w-full min-h-screen">
      <div className="absolute w-full h-full bg-background lg:bg-background/50 inset-0" />
      <div className="relative flex justify-center pt-24">
        <div className="w-full sm:w-3/5 lg:w-2/5 lg:max-w-md">
          <div className="bg-background/70 px-8 py-12 sm:px-16 sm:py-16 mt-2 w-full rounded-md">
            <h1 className="text-ink text-4xl mb-8 font-semibold">{title}</h1>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AuthShell;
