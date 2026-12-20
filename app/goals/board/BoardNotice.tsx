"use client";

import { useEffect, useRef, useState } from "react";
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
// Undo needs time to read and reach.
const UNDO_HIDE_AFTER_MS = 10_000;

export function BoardNotice({ notice, raised, onDismiss }: { notice: BoardNoticeValue | null; raised: boolean; onDismiss: () => void }) {
  const key = notice?.key;
  const duration = notice?.undo ? UNDO_HIDE_AFTER_MS : HIDE_AFTER_MS;
  // Hover and focus hold the notice; they are tied to its key so a new notice never starts held.
  const [hoverKey, setHoverKey] = useState<number | null>(null);
  const [focusKey, setFocusKey] = useState<number | null>(null);
  const held = key !== undefined && (hoverKey === key || focusKey === key);
  const remaining = useRef({ key: -1, ms: 0 });
  useEffect(() => {
    if (key === undefined || held) return;
    if (remaining.current.key !== key) remaining.current = { key, ms: duration };
    const startedAt = Date.now();
    const timer = window.setTimeout(onDismiss, remaining.current.ms);
    return () => {
      window.clearTimeout(timer);
      remaining.current.ms = Math.max(0, remaining.current.ms - (Date.now() - startedAt));
    };
  }, [key, held, duration, onDismiss]);

  // The live region stays mounted so the first message is announced.
  return (
    <BodyPortal>
      <div role="status" aria-atomic="true">
        {notice ? (
          <div
            className={styles.notice}
            data-raised={raised ? "true" : undefined}
            onPointerEnter={() => setHoverKey(notice.key)}
            onPointerLeave={() => setHoverKey(null)}
            onFocus={() => setFocusKey(notice.key)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setFocusKey(null);
            }}
          >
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
