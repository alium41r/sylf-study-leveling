"use client";

// Audio window: lazily embeds the Focus sound mixer. Playback lives in the global AcousticsProvider/CustomAudioProvider singletons,
// so this window is only a control surface: closing it never stops the sound, and a second copy would only double the visualisers
// (hence tool spec `multiple: false`).
import { lazy, Suspense } from "react";
import type { ToolProps } from "./contract";
import styles from "./AudioTool.module.css";

const AudioMixerTool = lazy(() => import("@/app/focus/components/tools/AudioMixerTool"));

function MixerSkeleton() {
  return (
    <div className={styles.skeleton} aria-busy="true" aria-label="Loading sounds">
      <div className={`${styles.bar} ${styles.barTall} sylf-shimmer`} />
      <div className={`${styles.bar} ${styles.barRow} sylf-shimmer`} />
      <div className={`${styles.bar} ${styles.barRow} sylf-shimmer`} />
      <div className={`${styles.bar} ${styles.barRow} sylf-shimmer`} />
    </div>
  );
}

export default function AudioTool(_props: ToolProps) {
  return (
    <div className={styles.root} data-testid="audio-tool">
      <div className={styles.body}>
        <Suspense fallback={<MixerSkeleton />}>
          <AudioMixerTool />
        </Suspense>
      </div>
      <p className={styles.caption}>Sound keeps playing after you close this window.</p>
    </div>
  );
}
