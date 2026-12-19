import { AlertTriangle, Check } from "lucide-react";
import type { ImageTelemetry } from "./studio-types";
import styles from "./studio.module.css";

export function Telemetry({ value }: { value: ImageTelemetry }) {
  return (
    <div className={styles.telemetry}>
      <span className={styles.pill}>{value.width}×{value.height}</span>
      <span className={styles.pill} data-ok={value.isRecommended16x9 ? "true" : "warn"}>
        {value.isRecommended16x9 ? <Check size={12} aria-hidden="true" /> : null}
        {value.isRecommended16x9 ? "16:9" : `${value.aspectRatio}:1`}
      </span>
      <span className={styles.pill} data-ok={value.isValidResolution ? "true" : "bad"}>
        {value.isValidResolution ? <Check size={12} aria-hidden="true" /> : <AlertTriangle size={12} aria-hidden="true" />}
        {value.isValidResolution ? "720p+" : "Under 720p"}
      </span>
      <span className={styles.pill}>{(value.sizeBytes / 1024 / 1024).toFixed(2)} MB</span>
    </div>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className={styles.notice} role="alert">
      <AlertTriangle size={16} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
