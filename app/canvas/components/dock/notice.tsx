"use client";

// A short-lived status line for the dock ("The Workspace is full. Close a window first."). The app has no shared toast provider the
// canvas can reach, so the dock owns its own: a polite live region that clears itself.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./dock.module.css";

export const NOTICE_MS = 3200;
export const WORKSPACE_FULL = "The Workspace is full. Close a window first.";

export function useDockNotice(): { notice: (message: string) => void; node: ReactNode } {
  const [message, setMessage] = useState<{ text: string; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const key = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const notice = useCallback((text: string) => {
    clearTimeout(timer.current);
    key.current += 1;
    setMessage({ text, key: key.current });
    timer.current = setTimeout(() => setMessage(null), NOTICE_MS);
  }, []);
  const node = (
    <div className={styles.noticeHost} role="status" aria-live="polite">
      {message ? <div key={message.key} className={styles.notice}>{message.text}</div> : null}
    </div>
  );
  return { notice, node };
}
