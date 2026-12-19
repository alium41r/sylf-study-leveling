"use client";

import React, { useState, type ReactNode } from "react";
import { Award, BookOpen, Clock, Eye, MessageCircle, Radio, Trophy, UserPlus } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import { clearClientCache } from "@/lib/client-data-cache";
import { IconRow, NoticeLine } from "./AccountBits";
import { PRIVACY_FIELDS, PRIVACY_LEVELS, type Notice } from "./account-model";
import type { AccountData } from "./useAccountData";
import styles from "./account.module.css";

const ICONS: Record<(typeof PRIVACY_FIELDS)[number]["key"], ReactNode> = {
  profileVisibility: <Eye size={20} />,
  showOnlineStatus: <Radio size={20} />,
  showCurrentSession: <BookOpen size={20} />,
  showStudyHours: <Clock size={20} />,
  showRank: <Award size={20} />,
  showAchievements: <Trophy size={20} />,
  allowFriendRequests: <UserPlus size={20} />,
  allowDirectMessages: <MessageCircle size={20} />,
};

/** Privacy sheet: who sees what. State lives in useAccountData so the tile can show the profile level. */
export default function PrivacyInformation({
  data,
  onBusyChange,
}: {
  data: Pick<AccountData, "privacy" | "privacyLoaded" | "privacyDirty" | "setPrivacyValue" | "markPrivacySaved">;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { privacy, privacyLoaded, privacyDirty, setPrivacyValue, markPrivacySaved } = data;
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<Notice | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!privacyDirty) return;
    setIsSaving(true);
    onBusyChange?.(true);
    setStatus(null);
    try {
      const res = await fetch("/api/user/privacy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(privacy),
      });
      const body = await res.json();
      if (res.ok) {
        clearClientCache();
        setStatus({ tone: "success", message: body.message || "Saved." });
        markPrivacySaved();
      } else {
        setStatus({ tone: "error", message: body.error || "An error occurred." });
      }
    } catch {
      setStatus({ tone: "error", message: "Failed to connect to the server." });
    } finally {
      setIsSaving(false);
      onBusyChange?.(false);
    }
  };

  if (!privacyLoaded) return <div className={`sylf-shimmer ${styles.skeletonBlock}`} aria-hidden="true" />;

  return (
    <form onSubmit={handleSave} className={`${styles.stack} ${styles.form}`}>
      <NoticeLine notice={status} />
      <div className={styles.rows}>
        {PRIVACY_FIELDS.map((field) => (
          <IconRow key={field.key} icon={ICONS[field.key]} label={field.label}>
            <select
              aria-label={field.label}
              className={`${styles.select} ${styles.levelSelect}`}
              value={privacy[field.key] ?? "PUBLIC"}
              disabled={isSaving}
              onChange={(e) => {
                setPrivacyValue(field.key, e.target.value);
                if (status) setStatus(null);
              }}
            >
              {PRIVACY_LEVELS.map((level) => (
                <option key={level.value} value={level.value}>
                  {level.label}
                </option>
              ))}
            </select>
          </IconRow>
        ))}
      </div>
      <div className={styles.actions}>
        <Button type="submit" variant="solid" disabled={!privacyDirty || isSaving}>
          {isSaving ? "Saving" : "Save"}
        </Button>
      </div>
    </form>
  );
}
