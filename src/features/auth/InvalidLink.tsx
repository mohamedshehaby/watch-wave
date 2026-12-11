import React from "react";
import { Link } from "@/i18n/navigation";

/** The bad, used or expired link state shared by the reset and verify pages. */
function InvalidLink({ href, action }: { href: string; action: string }) {
  return (
    <p className="text-neutral-300">
      This link is invalid or has expired.{" "}
      <Link className="text-white underline" href={href}>
        {action}
      </Link>
    </p>
  );
}

export default InvalidLink;
