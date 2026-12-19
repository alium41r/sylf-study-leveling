"use client";

import type { ReactNode } from "react";
import { AlertCircle, Check } from "lucide-react";
import type { Notice } from "./account-model";
import styles from "./account.module.css";

/** Result line inside a sheet. Errors are role=alert so they are announced and never silent. */
export function NoticeLine({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  const isError = notice.tone === "error";
  return (
    <div className={`${styles.notice} ${isError ? styles.noticeError : styles.noticeOk}`} role={isError ? "alert" : "status"}>
      {isError ? <AlertCircle size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
      <span>{notice.message}</span>
    </div>
  );
}

/** Icon + label row used by Security, Privacy and Danger. */
export function IconRow({
  icon,
  label,
  value,
  tone,
  children,
}: {
  icon: ReactNode;
  label: string;
  value?: ReactNode;
  tone?: "danger";
  children?: ReactNode;
}) {
  return (
    <div className={`${styles.row} ${tone === "danger" ? styles.rowDanger : ""}`}>
      <span className={styles.rowIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={styles.rowText}>
        <span className={styles.rowLabel}>{label}</span>
        {value ? <span className={styles.rowValue}>{value}</span> : null}
      </span>
      {children}
    </div>
  );
}
