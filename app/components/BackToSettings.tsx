"use client";

import { useRouter } from "next/navigation";
import { useSettings } from "./SettingsContext";

/**
 * Back button for settings sub-pages.
 * Navigates back to the origin route (where the user was before entering settings)
 * and immediately re-opens the settings panel overlay.
 * `iconOnly` renders just the chevron (44px target) with an aria-label; behaviour is identical.
 */
export default function BackToSettings({ iconOnly = false }: { iconOnly?: boolean } = {}) {
  const router = useRouter();
  const { openSettings, originRoute } = useSettings();

  const handleClick = () => {
    // 1. Immediately open the System Hub overlay so it renders with 0ms lag
    // and covers the screen before any background navigation can be perceived.
    openSettings();

    // 2. Silently update the background route to origin route so the underlying
    // page and browser history stay clean without showing any intermediate pages.
    const target = originRoute && !originRoute.startsWith("/settings") ? originRoute : "/dashboard";
    router.replace(target);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={iconOnly ? undefined : "settings-page-back"}
      aria-label={iconOnly ? "Back to System Hub" : undefined}
      style={
        iconOnly
          ? {
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 44,
              height: 44,
              flexShrink: 0,
              borderRadius: "var(--aloft-radius-control, 12px)",
              border: "var(--aloft-border-plane, 1px) solid var(--aloft-border-color, var(--border-subtle))",
              background: "var(--surface-1)",
              color: "var(--text-secondary)",
              cursor: "pointer",
            }
          : undefined
      }
    >
      <svg className="w-4 h-4" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
      </svg>
      {!iconOnly && "Back to System Hub"}
    </button>
  );
}
