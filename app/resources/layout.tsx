import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { pageHasResourcesAccess } from "@/lib/resources/server/access";

// Every Resources page is checked on the server before anything renders: switched off, signed out, or not yet approved all
// answer 404, so the section's existence is not revealed. The rail hiding the entry is only a courtesy.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: "noindex, nofollow, noarchive", referrer: "no-referrer" };

export default async function ResourcesLayout({ children }: { children: ReactNode }) {
  if (!(await pageHasResourcesAccess())) notFound();
  return children;
}
