import type { Metadata } from "next";
import { redirect } from "next/navigation";
import JourneyLanding from "./components/landing/journey/JourneyLanding";
import { isPrelaunchMode } from "@/lib/prelaunch";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sylf — A calmer place to study",
  description:
    "Sign in to Sylf — your study workspace for planning, focus sessions, progress tracking, and your companion.",
};

export default function Home() {
  if (isPrelaunchMode()) {
    return <JourneyLanding />;
  }
  redirect("/login");
}
