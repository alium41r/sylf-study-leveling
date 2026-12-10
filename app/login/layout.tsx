import type { Metadata } from "next";
import type { ReactNode } from "react";

// The sign-in page is never indexed or archived (Resources is reached through it).
export const metadata: Metadata = { robots: "noindex, nofollow, noarchive" };

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
