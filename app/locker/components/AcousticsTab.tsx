"use client";

import React, { useMemo, useState } from "react";
import { useAcoustics } from "@/app/components/AcousticsContext";
import { useCustomAudio } from "@/app/components/CustomAudioContext";
import { FALLBACK_SOUNDSCAPES } from "@/app/components/acoustics/fallback-soundscapes";
import {
  AmbientMixer,
  FilterChips,
  LevelBars,
  PlayPauseIcon,
  SOUND_CATEGORIES,
  VolumeControl,
  categoryLabel,
  soundStyles as s,
  useCustomAudioLevels,
} from "@/app/components/acoustics/SoundControls";
import {
  CustomAudioTab,
  formatBytes,
  formatTime,
  getFormatChip,
  PlaybackTimeDisplay,
  SeekBar,
} from "./CustomAudioTab";
import { FolderOpen, Repeat, RotateCcw, SkipBack, SkipForward } from "lucide-react";

export function AcousticsTab() {
  const {
    tracks,
    activeTrack,
    isPlaying,
    masterVolume,
    layerVolumes,
    frequencyData,
    playTrack,
    togglePlay,
    pause,
    setMasterVolume,
    setLayerVolume,
    playNextTrack,
    playPreviousTrack,
  } = useAcoustics({ subscribeFrequency: true });

  const customAudio = useCustomAudio();

  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const allTracks = tracks.length > 0 ? tracks : FALLBACK_SOUNDSCAPES;

  // ─── Unified Active Source Determination ──────────────────
  // Show custom audio if custom tab is selected and tracks exist, or if custom audio is playing, or if custom audio has an active track and soundscape is not playing
  const isCustomActive = Boolean(
    (selectedCategory === "CUSTOM" && (customAudio.activeEntry || customAudio.library.length > 0)) ||
      customAudio.isPlaying ||
      (customAudio.activeTrackId && !isPlaying)
  );

  const activeCustomTrack =
    customAudio.activeEntry ||
    (selectedCategory === "CUSTOM" && customAudio.library.length > 0 ? customAudio.library[0] : null);

  const showCustom = Boolean(isCustomActive && activeCustomTrack);
  const customLevels = useCustomAudioLevels(customAudio.isPlaying && showCustom);
  const deckPlaying = showCustom ? customAudio.isPlaying : isPlaying;
  const deckTrack = activeTrack ?? allTracks[0] ?? null;

  const filteredTracks =
    selectedCategory === "ALL"
      ? allTracks
      : allTracks.filter((t) => t.category.toUpperCase() === selectedCategory.toUpperCase());

  const categoryOptions = useMemo(
    () => [
      ...SOUND_CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        count: c.id === "ALL" ? allTracks.length : allTracks.filter((t) => t.category.toUpperCase() === c.id).length,
      })),
      { id: "CUSTOM", label: "My audio", count: customAudio.library.length, icon: FolderOpen },
    ],
    [allTracks, customAudio.library.length]
  );

  const handleDeckPlay = () => {
    if (showCustom && activeCustomTrack) {
      if (isPlaying) pause();
      if (customAudio.activeTrackId !== activeCustomTrack.id) {
        customAudio.playTrack(activeCustomTrack.id);
      } else {
        customAudio.togglePlay();
      }
      return;
    }
    if (customAudio.isPlaying) customAudio.pause();
    togglePlay();
  };

  const deckTitle = showCustom && activeCustomTrack ? activeCustomTrack.title : deckTrack?.title ?? "Soundscape";

  return (
    <section aria-labelledby="acoustics-heading" className="flex flex-col gap-5 sm:gap-6 w-full min-w-0">
      <h2 id="acoustics-heading" className="sr-only">
        Acoustics
      </h2>

      {/* ─── Now playing ─────────────────────────────────────────── */}
      <div className={`${s.panel} p-4 sm:p-5 flex flex-col gap-4 w-full min-w-0`} aria-label="Now playing" role="region">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className={s.art}>
            <LevelBars
              levels={showCustom ? customLevels : frequencyData}
              active={deckPlaying}
              count={7}
              height={26}
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className={`${s.eyebrow} truncate`}>
              {deckPlaying ? <span className="text-accent-text">Playing</span> : "Paused"}
              <span aria-hidden="true"> · </span>
              {showCustom && activeCustomTrack
                ? `${getFormatChip(activeCustomTrack.originalFilename, activeCustomTrack.mimeType)} · My audio`
                : [categoryLabel(deckTrack?.category), deckTrack?.frequency].filter(Boolean).join(" · ")}
            </p>
            <h3 className={`${s.title} text-lg sm:text-2xl truncate`} title={deckTitle}>
              {deckTitle}
            </h3>
            <p className={`${s.meta} truncate`}>
              {showCustom && activeCustomTrack
                ? `${formatTime(activeCustomTrack.duration)} · ${formatBytes(activeCustomTrack.sizeBytes)}`
                : deckTrack?.description}
            </p>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <span className="hidden sm:flex">
              <button
                type="button"
                onClick={() => (showCustom ? customAudio.playPreviousTrack() : playPreviousTrack())}
                className={s.iconBtn}
                aria-label="Previous track"
                title="Previous track"
              >
                <SkipBack className="w-4 h-4" aria-hidden />
              </button>
            </span>
            <button
              type="button"
              onClick={handleDeckPlay}
              className={`${s.playBtn} ${s.playBtnLarge}`}
              aria-label={`${deckPlaying ? "Pause" : "Play"} ${deckTitle}`}
              title={deckPlaying ? "Pause" : "Play"}
            >
              <PlayPauseIcon playing={deckPlaying} className="w-5 h-5" />
            </button>
            <span className="hidden sm:flex">
              <button
                type="button"
                onClick={() => (showCustom ? customAudio.playNextTrack() : playNextTrack())}
                className={s.iconBtn}
                aria-label="Next track"
                title="Next track"
              >
                <SkipForward className="w-4 h-4" aria-hidden />
              </button>
            </span>
          </div>
        </div>

        {showCustom && activeCustomTrack ? (
          <div className="flex items-center gap-3 min-w-0">
            <SeekBar
              subscribeToTime={customAudio.subscribeToTime}
              getCurrentTime={customAudio.getCurrentTime}
              duration={customAudio.duration || activeCustomTrack.duration}
              onSeek={customAudio.seek}
            />
            <span className="shrink-0">
              <PlaybackTimeDisplay
                subscribeToTime={customAudio.subscribeToTime}
                getCurrentTime={customAudio.getCurrentTime}
                duration={customAudio.duration || activeCustomTrack.duration}
                isPlaying={customAudio.isPlaying}
              />
            </span>
          </div>
        ) : null}

        <div className={`${s.divider} pt-3 flex items-center gap-2 min-w-0`}>
          <div className="flex items-center gap-1 sm:hidden">
            <button
              type="button"
              onClick={() => (showCustom ? customAudio.playPreviousTrack() : playPreviousTrack())}
              className={s.iconBtn}
              aria-label="Previous track"
              title="Previous track"
            >
              <SkipBack className="w-4 h-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => (showCustom ? customAudio.playNextTrack() : playNextTrack())}
              className={s.iconBtn}
              aria-label="Next track"
              title="Next track"
            >
              <SkipForward className="w-4 h-4" aria-hidden />
            </button>
          </div>
          {showCustom ? (
            <VolumeControl
              value={customAudio.volume}
              onChange={customAudio.setVolume}
              onToggleMute={customAudio.toggleMute}
              className="flex-1 sm:max-w-sm"
            />
          ) : (
            <VolumeControl
              value={masterVolume}
              onChange={setMasterVolume}
              onToggleMute={() => setMasterVolume(masterVolume > 0 ? 0 : 75)}
              className="flex-1 sm:max-w-sm"
            />
          )}
          {showCustom ? (
            <div className="flex items-center gap-1 ml-auto shrink-0">
              <button
                type="button"
                onClick={customAudio.restart}
                className={s.iconBtn}
                aria-label="Restart track"
                title="Restart track"
              >
                <RotateCcw className="w-4 h-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={customAudio.toggleLoop}
                className={s.iconBtn}
                aria-pressed={customAudio.loop}
                aria-label="Loop track"
                title={customAudio.loop ? "Loop on" : "Loop off"}
              >
                <Repeat className="w-4 h-4" aria-hidden />
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* ─── Library + mixer ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-5 sm:gap-6 items-start w-full min-w-0">
        <div className="flex flex-col gap-4 min-w-0">
          <FilterChips
            label="Sound categories"
            options={categoryOptions}
            value={selectedCategory}
            onChange={setSelectedCategory}
            wrap
            className="self-start"
          />

          {selectedCategory === "CUSTOM" ? (
            <CustomAudioTab />
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 w-full min-w-0">
              {filteredTracks.map((track) => {
                const isCurrentTrack = activeTrack?.id === track.id && !showCustom;
                const isCurrentPlaying = isCurrentTrack && isPlaying;

                return (
                  <li key={track.id} className="min-w-0 flex">
                    <button
                      type="button"
                      onClick={() => {
                        if (customAudio.isPlaying) {
                          customAudio.pause();
                        }
                        if (activeTrack?.id === track.id) {
                          togglePlay();
                        } else {
                          playTrack(track);
                        }
                      }}
                      aria-pressed={isCurrentPlaying}
                      aria-label={`${isCurrentPlaying ? "Pause" : "Play"} ${track.title}`}
                      className={`${s.soundCard} ${isCurrentTrack ? s.soundCardCurrent : ""}`}
                    >
                      <span className="flex items-center justify-between gap-2 w-full">
                        <span className={`${s.eyebrow} truncate`}>{categoryLabel(track.category)}</span>
                        <span className={`${s.glyph} ${isCurrentPlaying ? s.glyphOn : ""}`} aria-hidden="true">
                          {isCurrentPlaying ? (
                            <LevelBars levels={frequencyData} active count={3} height={12} />
                          ) : (
                            <PlayPauseIcon playing={false} className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </span>
                      <span className="flex flex-col gap-1 min-w-0 w-full">
                        <span className={s.soundCardTitle}>{track.title}</span>
                        {track.description ? <span className={s.soundCardBody}>{track.description}</span> : null}
                      </span>
                      {track.frequency ? (
                        <span className={`${s.numeric} mt-auto truncate w-full`}>{track.frequency}</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className={`${s.panel} p-3 lg:sticky lg:top-6 min-w-0`} aria-label="Ambient layers">
          <AmbientMixer layerVolumes={layerVolumes} setLayerVolume={setLayerVolume} />
        </aside>
      </div>
    </section>
  );
}
