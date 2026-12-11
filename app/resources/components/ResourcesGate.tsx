"use client";
// The mobile client's check before showing Resources, matching the web layout: approved students see the library, other
// signed-in students the screen that asks for access. It is a courtesy: every Resources API checks access on the server, so a
// client that skips this sees nothing it could not already reach.
import type { ReactNode } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import ResourcesRequestScreen from "./ResourcesRequestScreen";

export default function ResourcesGate({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  // While the account is still being read, show nothing rather than a screen that flashes for approved students.
  if (isLoading && !user) return null;
  const status = user?.resources;
  if (status === "approved") return <>{children}</>;
  if (status === "pending" || status === "requested" || status === "revoked") return <ResourcesRequestScreen status={status} />;
  return <p style={{ padding: 24, color: "var(--aloft-ink-soft, var(--text-secondary))" }}>This page could not be found.</p>;
}
