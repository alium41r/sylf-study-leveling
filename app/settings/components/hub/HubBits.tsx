"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import styles from "./hub.module.css";

/** Small text link (44px tall target). */
export function HubLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={styles.link}>
      {children}
    </Link>
  );
}

/** Small icon + text pill. */
export function HubChip({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={styles.chip}>
      {icon && <span aria-hidden="true">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}
