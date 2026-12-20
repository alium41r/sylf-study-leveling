"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { Button, IconButton } from "@/app/components/aloft/ui";
import { BodyPortal } from "./BodyPortal";
import styles from "./Board.module.css";

export interface BoardNoticeValue {
  /** Changes with every notice, so an identical message re-arms the timer. */
  key: number;
  text: string;
  undo?: () => void;
}

const HIDE_AFTER_MS = 5000;

export function BoardNotice({ notice, raised, onDismiss }: { notice: BoardNoticeValue | null; raised: boolean; onDismiss: () => void }) {
  const key = notice?.key;
  useEffect(() => {
    if (key === undefined) return;
    const timer = window.setTimeout(onDismiss, HIDE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [key, onDismiss]);

  // The live region stays mounted so the first message is announced.
  return (
    <BodyPortal>
      <div role="status" aria-atomic="true">
        {notice ? (
          <div className={styles.notice} data-raised={raised ? "true" : undefined}>
            <p className={styles.noticeText}>{notice.text}</p>
            {notice.undo ? (
              <Button
                size="small"
                onClick={() => {
                  notice.undo?.();
                  onDismiss();
                }}
              >
                Undo
              </Button>
            ) : null}
            <IconButton label="Dismiss" icon={<X size={16} aria-hidden="true" />} onClick={onDismiss} />
          </div>
        ) : null}
      </div>
    </BodyPortal>
  );
}
