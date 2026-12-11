import { notFound } from "next/navigation";

/** Any URL no route matches, in either locale, so the 404 renders inside the locale's layout. */
export default function CatchAll() {
  notFound();
}
