import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { pageResourcesStatus } from "@/lib/resources/server/access";
import ResourcesRequestScreen from "./components/ResourcesRequestScreen";

// Every Resources page is checked on the server before anything renders. Switched off or signed out answers 404. A signed-in
// student who is not approved sees only the screen that asks for access, on every Resources address; nothing of the library is
// rendered or fetched for them, and every Resources API answers 404 until an administrator approves the account.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: "noindex, nofollow, noarchive", referrer: "no-referrer" };

export default async function ResourcesLayout({ children }: { children: ReactNode }) {
  const status = await pageResourcesStatus();
  if (status === "off") notFound();
  if (status !== "approved") return <ResourcesRequestScreen status={status} />;
  return children;
}
