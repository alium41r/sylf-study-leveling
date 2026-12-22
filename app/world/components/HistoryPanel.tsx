"use client";

import { useEffect, useState } from "react";
import { Button, Callout } from "@/app/components/aloft/ui";
import type { WorldVersionInfo } from "@/lib/world/doc";
import { Sheet } from "./kit";
import type { WorldHistory } from "./WorldInterface";
import styles from "../world.module.css";

const REASONS: Record<WorldVersionInfo["reason"], string> = { auto: "Autosave", "before-removal": "Before a big removal", "before-restore": "Before a restore" };

export function HistoryPanel({ history, onClose }: { history: WorldHistory; onClose: () => void }) {
  const [versions, setVersions] = useState<WorldVersionInfo[] | null | "loading">("loading");
  const [asking, setAsking] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [list] = useState(() => history.list);

  useEffect(() => {
    let stale = false;
    void list().then((next) => {
      if (!stale) setVersions(next);
    });
    return () => {
      stale = true;
    };
  }, [list]);

  const restore = async (id: string) => {
    setBusy(true);
    setFailed(false);
    const done = await history.restore(id);
    setBusy(false);
    if (done) onClose();
    else setFailed(true);
  };

  return (
    <Sheet title="History" side="right" onClose={onClose}>
      <p>Restoring an earlier version keeps your island as it is now first, so you can bring it back.</p>
      {versions === "loading" ? <p role="status">Reading your history</p> : null}
      {versions === null ? <p>History is not available right now.</p> : null}
      {Array.isArray(versions) && !versions.length ? <p>No earlier versions yet. They appear as you build.</p> : null}
      {failed ? <div role="alert"><Callout tone="critical" title="That version could not be restored">Nothing was changed.</Callout></div> : null}
      {Array.isArray(versions) ? (
        <ul className={styles.versions}>
          {versions.map((version) => (
            <li key={version.id}>
              <span>
                <span data-instrument>{new Date(version.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>
                <small>{REASONS[version.reason]}</small>
              </span>
              {asking === version.id ? (
                <Button size="small" variant="emphasis" disabled={busy} onClick={() => void restore(version.id)}>Confirm restore</Button>
              ) : (
                <Button size="small" disabled={busy} onClick={() => setAsking(version.id)}>Restore</Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </Sheet>
  );
}
