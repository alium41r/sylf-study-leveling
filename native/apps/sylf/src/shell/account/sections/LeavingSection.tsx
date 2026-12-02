// Reset local cache, reset progress, and permanently delete account with two-step warning + ProofSheet verification.
import { useState } from "react";
import { Button, Dialog, useNotice } from "@sylf/design-system";
import type { Proof, UserStats } from "@sylf/backend";
import { useBackend } from "../../backend";
import { useStudySession } from "../../context";
import { ProofSheet } from "../ProofSheet";
import { verificationMethod } from "../settings-model";
import { AccountSection, SettingsGroup, SettingsRow } from "./Section";

type Step = { kind: "reset" | "delete"; stage: "warn" | "prove" } | null;

export function LeavingSection({ stats, onDeleted }: { stats: UserStats | null; onDeleted: () => void }) {
  const backend = useBackend();
  const session = useStudySession();
  const notice = useNotice();
  const [step, setStep] = useState<Step>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);
  const by = stats ? verificationMethod(stats) : "code";

  const resetCache = async () => {
    if (!backend || clearingCache) return;
    setClearingCache(true);
    setCacheCleared(false);
    try {
      await backend.resetLocalCache();
      setCacheCleared(true);
      notice("Local cache cleared. Notes and Timer Journal were left untouched.");
    } finally {
      setClearingCache(false);
    }
  };

  const reset = async (proof: Proof) => {
    if (!backend) return;
    await backend.reads.account.resetProgress(proof);
    for (const tag of ["progress", "traveller", "today", "sessions", "plan"]) {
      backend.resources.invalidate(tag);
    }
    notice("Progress reset.");
  };

  const remove = async (proof: Proof) => {
    if (!backend) return;
    const owner = backend.auth.getSnapshot().userId ?? stats?.id ?? null;
    await backend.reads.account.deleteAccount(proof);
    // Discard cached sessions, unsent study journal, and offline reads owned by the removed account.
    if (session.state().active?.ownerId === owner) session.end();
    if (owner !== null) {
      session.forgetOwner(owner);
      backend.forgetOwner(owner);
    }
    onDeleted();
    await backend.auth.signOut();
  };

  return (
    <AccountSection title="Reset & delete" subtitle="Device cache and permanent account actions." testID="account-section-leaving">
      <SettingsGroup label="This device">
        <SettingsRow
          icon="reset"
          title="Reset local cache"
          detail={
            cacheCleared
              ? "Cache cleared. Notes and Timer Journal were not touched."
              : "Clears cached server data on this device. Notes and Timer Journal stay untouched."
          }
          trailing={
            <Button
              title={clearingCache ? "Clearing" : "Reset"}
              size="small"
              variant="ghost"
              disabled={clearingCache || !backend}
              testID="account-reset-cache"
              onPress={() => void resetCache()}
            />
          }
        />
      </SettingsGroup>

      {stats ? (
        <SettingsGroup label="Account data" tone="critical">
          <SettingsRow
            icon="reset"
            title="Reset progress"
            detail="Erases XP, streaks, quests & study logs"
            trailing={
              <Button
                title="Reset"
                size="small"
                variant="ghost"
                testID="account-reset-progress"
                onPress={() => setStep({ kind: "reset", stage: "warn" })}
              />
            }
            divider
          />
          <SettingsRow
            icon="trash"
            iconTone="critical"
            title="Delete account"
            titleTone="critical"
            detail="Removes account & all data across devices"
            trailing={
              <Button
                title="Delete"
                size="small"
                variant="critical"
                testID="account-delete"
                onPress={() => setStep({ kind: "delete", stage: "warn" })}
              />
            }
          />
        </SettingsGroup>
      ) : null}

      <Dialog
        open={step?.stage === "warn"}
        onClose={() => setStep(null)}
        title={step?.kind === "delete" ? "Delete your account?" : "Reset your progress?"}
        message={
          step?.kind === "delete"
            ? "Your account, study record, quests, goals, friends and everything you own are permanently deleted across every device. This can't be undone."
            : "Your level, XP, streak, Sylph history, quests and study sessions are erased. Your account, friends, subjects and purchases stay. This can't be undone."
        }
        actions={[
          { label: "Cancel", onPress: () => setStep(null) },
          {
            label: "Continue",
            variant: "critical",
            onPress: () => setStep((current) => (current ? { ...current, stage: "prove" } : null)),
          },
        ]}
      />

      {stats ? (
        <ProofSheet
          open={step?.stage === "prove"}
          onClose={() => setStep(null)}
          action={step?.kind === "delete" ? "DELETE_ACCOUNT" : "RESET_PROGRESS"}
          title={step?.kind === "delete" ? "Delete account" : "Reset progress"}
          consequence={
            by === "password"
              ? "Enter your password to confirm."
              : `Enter the verification code sent to ${stats.email ?? "your address"}.`
          }
          confirmLabel={step?.kind === "delete" ? "Delete account" : "Reset progress"}
          by={by}
          critical
          onConfirm={step?.kind === "delete" ? remove : reset}
        />
      ) : null}
    </AccountSection>
  );
}
