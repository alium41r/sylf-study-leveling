import type { ReactNode } from "react";
import styles from "./kit.module.css";

export function Key({ children }: { children: ReactNode }) {
  return <kbd className={styles.key}>{children}</kbd>;
}
