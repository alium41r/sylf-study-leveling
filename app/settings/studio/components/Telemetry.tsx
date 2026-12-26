import { AlertTriangle, Check } from "lucide-react";
import type { ImageTelemetry } from "./studio-types";
import styles from "./studio.module.css";

export function Telemetry({ value }: { value: ImageTelemetry }) {
  const isMobile = value.viewport === "mobile";
  const ratioOk = isMobile ? value.isRecommended9x16 : value.isRecommended16x9;
  const ratioLabel = isMobile ? "9:16" : "16:9";
  return (
    <div className={styles.telemetry}>
      <span className={styles.pill}>{value.width}×{value.height}</span>
      <span className={styles.pill} data-ok={ratioOk ? "true" : "warn"}>
        {ratioOk ? <Check size={12} aria-hidden="true" /> : null}
        {ratioOk ? ratioLabel : `${value.aspectRatio}:1`}
      </span>
      <span className={styles.pill} data-ok={value.isValidResolution ? "true" : "bad"}>
        {value.isValidResolution ? <Check size={12} aria-hidden="true" /> : <AlertTriangle size={12} aria-hidden="true" />}
        {value.isValidResolution ? (isMobile ? "720×1280+" : "720p+") : (isMobile ? "Under 720×1280" : "Under 720p")}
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
