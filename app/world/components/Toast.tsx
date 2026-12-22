"use client";

import { useEffect, useState } from "react";
import { Marker } from "@/app/components/aloft/ui";
import { Surface } from "./kit";
import styles from "../world.module.css";

export function ToastPill({ text, tone }: { text: string; tone: "plain" | "good" | "warn" }) {
  return (
    <Surface as="p" className={styles.note} tone={tone === "warn" ? "caution" : "plain"} data-solid>
      {tone === "good" ? <Marker /> : null}
      {text}
    </Surface>
  );
}

/** A passing word from the world. It leaves on a timer, since reduced motion would cut a fading animation short. */
export function Toast(props: { text: string; tone: "plain" | "good" | "warn" }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(false), 5000);
    return () => window.clearTimeout(timer);
  }, []);
  return shown ? <ToastPill {...props} /> : null;
}

export function SessionNote() {
  return (
    <Surface as="p" className={styles.note} tone="caution" role="status" data-solid>
      A study session is running. Time here does not count as study.
    </Surface>
  );
}
