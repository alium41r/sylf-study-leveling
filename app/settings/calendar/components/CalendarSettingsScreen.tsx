"use client";

import { CalendarDays } from "lucide-react";
import { AppearanceHubLayout } from "../../components/AppearanceHubLayout";

export function CalendarSettingsScreen() {
  return (
    <AppearanceHubLayout title="Calendar">
      <div className="aloft-surface" style={{ padding: "40px 24px", textAlign: "center" }}>
        <div
          style={{
            width: "64px",
            height: "64px",
            borderRadius: "var(--aloft-radius-full, 999px)",
            background: "var(--aloft-accent-wash, var(--accent-primary-dim))",
            border: "1px solid var(--aloft-accent-line, var(--accent-primary-mid))",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "0 auto 24px",
            color: "var(--aloft-accent-ink, var(--accent-primary))",
          }}
        >
          <CalendarDays size={30} strokeWidth={1.5} aria-hidden="true" />
        </div>

        <h2
          style={{
            fontFamily: "var(--aloft-font-interface)",
            fontSize: "1.5rem",
            fontWeight: 700,
            color: "var(--text-primary)",
            marginBottom: "12px",
          }}
        >
          Calendar Customization
        </h2>

        <p style={{ color: "var(--text-secondary)", maxWidth: "500px", margin: "0 auto 32px", lineHeight: 1.6 }}>
          Advanced personalization options for your Study Calendar are currently in development. Soon, you will be able to customize themes, apply color coding, toggle heatmaps, create custom tags, and configure your preferred display settings here.
        </p>

        <div style={{ display: "flex", justifyContent: "center", gap: "12px", flexWrap: "wrap" }}>
          {["Themes", "Color Coding", "Heatmaps", "Custom Tags"].map((feature) => (
            <span
              key={feature}
              style={{
                background: "var(--aloft-sunken, var(--surface-2))",
                border: "1px solid var(--aloft-line, var(--border-subtle))",
                padding: "6px 12px",
                borderRadius: "var(--aloft-radius-control, var(--aloft-radius-xl))",
                fontSize: "0.8rem",
                fontFamily: "var(--aloft-font-interface)",
                color: "var(--text-secondary)",
                letterSpacing: "0.05em",
              }}
            >
              {feature}
            </span>
          ))}
        </div>
      </div>
    </AppearanceHubLayout>
  );
}

export default CalendarSettingsScreen;
