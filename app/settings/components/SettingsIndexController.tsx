"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSettings } from "@/app/components/SettingsContext";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { DashboardSkeleton } from "@/app/components/ui/DeferredLoading";

/**
 * SettingsIndexController — Canonical controller for the /settings root.
 * Interprets query parameters like ?tab=account or OAuth params,
 * opens the global System Hub overlay, and returns to origin/dashboard.
 */
export function SettingsIndexController() {
  const router = useRouter();
  const { openSettings } = useSettings();
  const { showSkeleton, slow } = useDeferredLoading(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const search = window.location.hash.includes("?")
        ? window.location.hash.split("?")[1]
        : window.location.search;
      const searchParams = new URLSearchParams(search);
      const tab = searchParams.get("tab");

      if (tab) {
        router.replace(`/settings/${tab}${search ? `?${searchParams.toString()}` : ""}`);
        return;
      }

      // If OAuth or other query params are present without a specific tab, default to account
      if (searchParams.toString().length > 0) {
        router.replace(`/settings/account?${searchParams.toString()}`);
        return;
      }
    }
    openSettings();
    router.replace("/dashboard");
  }, [router, openSettings]);

  if (!showSkeleton) {
    return <div className="min-h-screen w-full" aria-busy="true" />;
  }

  return (
    <div className="w-full max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-8 min-h-screen">
      <DashboardSkeleton slow={slow} label="Opening System Hub..." />
    </div>
  );
}

export default SettingsIndexController;
