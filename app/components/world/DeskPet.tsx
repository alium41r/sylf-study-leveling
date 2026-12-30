"use client";

/** The pet beside the timer: asleep while the person focuses, awake in breaks, a hop when a stretch of focus ends. */
import { useEffect, useState } from "react";
import { useAloftReducedMotion } from "@/app/components/celebration/reduced-motion";
import { DESK_PET_FRAMES, DESK_PET_SHEET, framePosition, parseDeskPetSheet, type DeskPetClip, type DeskPetSheet } from "@/lib/world/desk-pet";
import { useDeskPetOn } from "./useDeskPetOn";
import { useWorldGoods } from "./useWorldGoods";
import styles from "./desk.module.css";

export type DeskPetMood = "focus" | "awake" | "done";

const SIZE = 96;
let loaded: DeskPetSheet | null = null;

/** The clips a change of mood plays, the last of which carries on. */
function script(mood: DeskPetMood, before: DeskPetMood | null): DeskPetClip[] {
  if (mood === "focus") return ["sleep"];
  if (mood === "done") return ["hop", "idle"];
  return before === "focus" ? ["hop", "idle"] : ["wake", "idle"];
}

function Sprite({ sheet, mood, still }: { sheet: DeskPetSheet; mood: DeskPetMood; still: boolean }) {
  const [play, setPlay] = useState(() => ({ mood, clips: script(mood, null), at: 0, step: 0 }));
  if (play.mood !== mood) setPlay({ mood, clips: script(mood, play.mood), at: 0, step: 0 });
  const name = still ? (mood === "focus" ? "sleep" : "idle") : play.clips[play.at];
  const clip = sheet.clips[name];

  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      setPlay((now) => {
        const current = sheet.clips[now.clips[now.at]];
        if (now.step + 1 < current.count) return { ...now, step: now.step + 1 };
        return now.at + 1 < now.clips.length ? { ...now, at: now.at + 1, step: 0 } : { ...now, step: 0 };
      });
    }, 1000 / clip.fps);
    return () => clearInterval(timer);
  }, [sheet, clip.fps, still]);

  const frame = clip.from + (still ? 0 : Math.min(play.step, clip.count - 1));
  return (
    <div
      className={styles.pet}
      role="img"
      aria-label={mood === "focus" ? "Your companion is asleep" : "Your companion is awake"}
      data-clip={name}
      style={{
        width: SIZE,
        height: SIZE,
        backgroundImage: `url(${DESK_PET_SHEET})`,
        backgroundSize: `${sheet.columns * SIZE}px auto`,
        backgroundPosition: framePosition(sheet, frame, SIZE),
      }}
    />
  );
}

export function DeskPet({ mood, lowPower = false }: { mood: DeskPetMood; lowPower?: boolean }) {
  const owned = useWorldGoods().owns("good:desk-pet");
  const on = useDeskPetOn();
  const reduced = useAloftReducedMotion();
  const [sheet, setSheet] = useState(loaded);
  const wanted = owned && on;

  useEffect(() => {
    if (!wanted || sheet) return;
    let live = true;
    void fetch(DESK_PET_FRAMES)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        loaded = parseDeskPetSheet(data);
        if (live) setSheet(loaded);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted, sheet]);

  if (!wanted || !sheet) return null;
  return <Sprite sheet={sheet} mood={mood} still={reduced || lowPower} />;
}
