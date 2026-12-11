"use client";
// The mobile client's check before showing Resources. It is a courtesy, like the rail: the web layout and every Resources API
// check access on the server, so a client that skips this sees nothing it could not already reach.
import type { ReactNode } from "react";
import { useAuth } from "@/app/components/AuthProvider";

export default function ResourcesGate({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  // While the account is still being read, show nothing rather than a not-found that flashes for approved students.
  if (isLoading && !user) return null;
  if (user?.resources === "approved") return <>{children}</>;
  return <p style={{ padding: 24, color: "var(--aloft-ink-soft, var(--text-secondary))" }}>This page could not be found.</p>;
}
