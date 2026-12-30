"use client";

/** The World soundscapes in the timer's sound tool. Theirs: they play. Not theirs: one short try each, then where to get them. */
import { useState, useSyncExternalStore } from "react";
import { PlayPauseIcon, VolumeControl, soundStyles as s } from "@/app/components/acoustics/SoundControls";
import { useWorldGoods } from "@/app/components/world/useWorldGoods";
import { WorldLock } from "@/app/components/world/WorldLock";
import { PREVIEW_SECONDS, worldSoundPlayer } from "@/lib/acoustics/world-sound-player";
import { WORLD_SOUNDS, type WorldSoundId } from "@/lib/acoustics/world-sounds";

export const useWorldSound = () =>
  useSyncExternalStore(worldSoundPlayer.subscribe, worldSoundPlayer.getState, worldSoundPlayer.getState);

/** `onStart` quiets the other players, so only one thing is the music. */
export function WorldSoundList({ onStart }: { onStart: () => void }) {
  const sound = useWorldSound();
  const owned = useWorldGoods().owns("good:sounds");
  const [failed, setFailed] = useState(false);

  const toggle = (id: WorldSoundId) => {
    if (sound.playing && sound.id === id) return worldSoundPlayer.stop();
    if (!owned && sound.tried.includes(id)) return;
    onStart();
    setFailed(!worldSoundPlayer.play(id, !owned));
  };

  return (
    <section className="flex flex-col gap-1 mt-3" aria-label="World sounds">
      <h3 className={`${s.eyebrow} px-1`}>World sounds</h3>
      <ul className="flex flex-col gap-0.5">
        {WORLD_SOUNDS.map(({ id, name, about }) => {
          const playing = sound.playing && sound.id === id;
          const spent = !owned && sound.tried.includes(id) && !playing;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => toggle(id)}
                disabled={spent}
                aria-pressed={playing}
                aria-label={playing ? `Pause ${name}` : owned ? `Play ${name}` : `Try ${name} for ${PREVIEW_SECONDS} seconds`}
                className={`${s.trackRow} ${playing ? s.trackRowCurrent : ""} disabled:opacity-60`}
              >
                <span className={`${s.glyph} ${playing ? s.glyphOn : ""}`} aria-hidden="true">
                  <PlayPauseIcon playing={playing} className="w-3.5 h-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={s.trackName}>{name}</span>
                  <span className={s.trackSub}>
                    {playing && sound.preview ? `A ${PREVIEW_SECONDS} second try` : spent ? "Tried" : about}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {owned ? (
        sound.playing ? <VolumeControl value={sound.volume} onChange={worldSoundPlayer.setVolume} onToggleMute={() => worldSoundPlayer.setVolume(sound.volume ? 0 : 70)} className="px-1" /> : null
      ) : (
        <div className="px-1 pt-1" aria-live="polite">
          <WorldLock sku="good:sounds" compact />
        </div>
      )}
      {failed ? <p className={`${s.meta} px-1`} role="alert">This browser could not start the sound.</p> : null}
    </section>
  );
}
