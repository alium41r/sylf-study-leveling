"use client";

import { useState } from "react";
import { Music, Pause, Play } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import { useAcoustics } from "@/app/components/AcousticsContext";
import { useCustomAudio } from "@/app/components/CustomAudioContext";
import styles from "../world.module.css";

/** Sylf's own player is hidden in World, so what it is playing can be paused from here. */
export function AudioRow() {
  const sylf = useAcoustics();
  const own = useCustomAudio();
  const now = own.isPlaying ? "own" : sylf.isPlaying ? "sylf" : null;
  // Remembered only so a person who pauses here can also press play again.
  const [seen, setSeen] = useState(now);
  if (now && now !== seen) setSeen(now);
  const source = now ?? seen;
  if (!source) return null;
  const player = source === "own" ? own : sylf;
  const title = (source === "own" ? own.activeEntry?.title : sylf.activeTrack?.title) ?? "Audio";
  const Icon = player.isPlaying ? Pause : Play;
  return (
    <div className={styles.audio} role="group" aria-label="Sylf audio">
      <Music size={16} aria-hidden="true" />
      <span>Sylf audio<small>{title}</small></span>
      <Button size="small" icon={<Icon aria-hidden="true" />} onClick={player.togglePlay} aria-label={player.isPlaying ? `Pause ${title}` : `Play ${title}`}>
        {player.isPlaying ? "Pause" : "Play"}
      </Button>
    </div>
  );
}
