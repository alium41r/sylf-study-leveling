"use client";

import Link from "next/link";
import type { WorldAccess } from "@/lib/world/ui/device";
import { MIN_HEIGHT, MIN_WIDTH } from "@/lib/world/ui/device";
import { Surface } from "./kit";
import { Stage } from "./Stage";
import styles from "../world.module.css";

const WHY: Record<Exclude<WorldAccess, "ok">, { title: string; text: string }> = {
  mobile: { title: "Sylf World needs a computer", text: "Open it on a laptop or desktop with a keyboard and a mouse or trackpad. The rest of Sylf works here as usual." },
  small: { title: "Make this window larger", text: `Sylf World needs a window at least ${MIN_WIDTH} by ${MIN_HEIGHT}. This page updates as you resize it.` },
  "no-webgl": { title: "This browser cannot draw Sylf World", text: "It needs 3D graphics (WebGL 2). Try an up to date browser on a computer, with hardware acceleration turned on." },
};

export function Unsupported({ reason }: { reason: Exclude<WorldAccess, "ok"> }) {
  return (
    <Stage>
      <Surface as="main" className={styles.card}>
        <p className={styles.muted}>Sylf World is a quiet set of floating islands where your study time becomes things you can build.</p>
        <h1 className={styles.title}>{WHY[reason].title}</h1>
        <p>{WHY[reason].text}</p>
        <div className={styles.row}>
          <Link href="/dashboard" className={styles.linkEmphasis}>Back to Home</Link>
        </div>
      </Surface>
    </Stage>
  );
}
