import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageHasResourcesAccess } from "@/lib/resources/server/access";
import ReaderBench from "./ReaderBench";

// Development-only: opens a PDF from this device in the Resources reader, until Resources has its own library (Phase 2).
// The NODE_ENV check runs on the server, and `proxy.ts` hides every /dev route in production as well.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sylf — Resources reader (development)", robots: "noindex, nofollow, noarchive", referrer: "no-referrer" };

export default async function ResourcesReaderDevPage() {
  if (process.env.NODE_ENV === "production" || !(await pageHasResourcesAccess())) notFound();
  return <ReaderBench />;
}
