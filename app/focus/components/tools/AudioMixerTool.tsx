"use client";

import React, { useState, useMemo, useRef, useCallback } from "react";
import { useAcoustics } from "@/app/components/AcousticsContext";
import { useCustomAudio } from "@/app/components/CustomAudioContext";
import { useFocusLowPower } from "@/lib/focus-low-power";
import { FALLBACK_SOUNDSCAPES } from "@/app/components/acoustics/fallback-soundscapes";
import {
  AMBIENT_LAYERS,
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
  formatTime,
  formatBytes,
  getFormatChip,
  PlaybackTimeDisplay,
  SeekBar,
} from "@/app/components/acoustics/CustomAudioLibrary";
import {
  SkipForward,
  SkipBack,
  Music,
  Sliders,
  FolderOpen,
  Upload,
  FileAudio,
  AlertCircle,
  Loader2,
} from "lucide-react";

import { WorldSoundList } from "./WorldSoundList";

type MixerView = "soundscapes" | "custom" | "layers";

export default function AudioMixerTool() {
  // In low power the visualizers hold still: no per-frame sampling of the audio, no rhythmic pulse.
  const lowPower = useFocusLowPower();
  const acoustics = useAcoustics({ subscribeFrequency: !lowPower });
  const customAudio = useCustomAudio();
  const [viewMode, setViewMode] = useState<MixerView>("soundscapes");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setImportLoading(true);
      setImportError(null);
      try {
        const result = await customAudio.importFile(file);
        if (!result.success) {
          setImportError(result.error || "Import failed.");
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to import file.";
        setImportError(message);
      } finally {
        setImportLoading(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    },
    [customAudio]
  );

  const {
    tracks,
    activeTrack,
    isPlaying,
    masterVolume,
    layerVolumes,
    frequencyData,
    playTrack,
    togglePlay,
    setMasterVolume,
    setLayerVolume,
    playNextTrack,
    playPreviousTrack,
  } = acoustics;

  const allTracks = tracks.length > 0 ? tracks : FALLBACK_SOUNDSCAPES;

  const isCustomActive = Boolean(
    customAudio.isPlaying || (customAudio.activeTrackId && !isPlaying)
  );
  const activeCustomTrack = customAudio.activeEntry;
  const showCustom = Boolean(isCustomActive && activeCustomTrack);
  const customLevels = useCustomAudioLevels(customAudio.isPlaying, lowPower);
  const deckPlaying = showCustom ? customAudio.isPlaying : isPlaying;

  const filteredTracks = useMemo(() => {
    if (selectedCategory === "ALL") return allTracks;
    return allTracks.filter(
      (t) => t.category.toUpperCase() === selectedCategory.toUpperCase()
    );
  }, [allTracks, selectedCategory]);

  const categoryOptions = useMemo(
    () =>
      SOUND_CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        count: c.id === "ALL" ? allTracks.length : allTracks.filter((t) => t.category.toUpperCase() === c.id).length,
      })),
    [allTracks]
  );

  const activeLayerCount = AMBIENT_LAYERS.filter(
    (l) => (layerVolumes[l.key] ?? 0) > 0
  ).length;

  const viewOptions = [
    { id: "soundscapes", label: "Sounds", count: allTracks.length, icon: Music },
    { id: "custom", label: "My audio", count: customAudio.library.length, icon: FolderOpen },
    { id: "layers", label: "Layers", count: activeLayerCount > 0 ? activeLayerCount : undefined, icon: Sliders },
  ];

  const playSoundscape = (track: (typeof allTracks)[number]) => {
    if (customAudio.isPlaying) customAudio.pause();
    if (activeTrack?.id === track.id && !isCustomActive) {
      togglePlay();
    } else {
      playTrack(track);
    }
  };

  const playCustom = (id: string) => {
    if (isPlaying) acoustics.pause();
    if (customAudio.activeTrackId === id) {
      customAudio.togglePlay();
    } else {
      customAudio.playTrack(id);
    }
  };

  const deckTitle = showCustom && activeCustomTrack ? activeCustomTrack.title : activeTrack?.title || "Forest Wind & Leaves";
  const deckMeta =
    showCustom && activeCustomTrack
      ? `${getFormatChip(activeCustomTrack.originalFilename, activeCustomTrack.mimeType)} · My audio · ${formatBytes(activeCustomTrack.sizeBytes)}`
      : [categoryLabel(activeTrack?.category), activeTrack?.frequency].filter(Boolean).join(" · ") || "Soundscape";

  return (
    <div className="flex flex-col h-full min-h-0 text-text-primary font-sans text-xs overflow-hidden">
      {/* ─── Now playing ─────────────────────────────────────────── */}
      <div className="border-b border-border-subtle p-3 flex flex-col gap-2 shrink-0" role="region" aria-label="Now playing">
        <div className="flex items-center gap-3 min-w-0">
          {showCustom ? (
            <button
              type="button"
              onClick={() => {
                if (isPlaying) acoustics.pause();
                customAudio.togglePlay();
              }}
              className={s.playBtn}
              aria-label={`${customAudio.isPlaying ? "Pause" : "Play"} ${deckTitle}`}
              title={customAudio.isPlaying ? "Pause Custom Audio" : "Play Custom Audio"}
            >
              <PlayPauseIcon playing={customAudio.isPlaying} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (customAudio.isPlaying) customAudio.pause();
                togglePlay();
              }}
              className={s.playBtn}
              aria-label={`${isPlaying ? "Pause" : "Play"} ${deckTitle}`}
              title={isPlaying ? "Pause Audio" : "Play Audio"}
            >
              <PlayPauseIcon playing={isPlaying} />
            </button>
          )}

          <div className="min-w-0 flex-1">
            <p className={`${s.title} text-[15px] truncate`} title={deckTitle}>
              {deckTitle}
            </p>
            <p className={`${s.trackSub}`}>
              <span className={deckPlaying ? "text-accent-text font-semibold" : undefined}>
                {deckPlaying ? "Playing" : "Paused"}
              </span>
              <span aria-hidden="true"> · </span>
              {deckMeta}
            </p>
          </div>

          <LevelBars
            levels={showCustom ? customLevels : frequencyData}
            active={deckPlaying}
            count={6}
            height={22}
            className="shrink-0 pr-1"
          />
        </div>

        {showCustom && activeCustomTrack ? (
          <div className="flex items-center gap-2 min-w-0">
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

        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => (isCustomActive ? customAudio.playPreviousTrack() : playPreviousTrack())}
            className={s.iconBtn}
            aria-label="Previous track"
            title="Previous Track"
          >
            <SkipBack className="w-4 h-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => (isCustomActive ? customAudio.playNextTrack() : playNextTrack())}
            className={s.iconBtn}
            aria-label="Next track"
            title="Next Track"
          >
            <SkipForward className="w-4 h-4" aria-hidden />
          </button>
          {showCustom ? (
            <VolumeControl
              value={customAudio.volume}
              onChange={customAudio.setVolume}
              onToggleMute={customAudio.toggleMute}
              className="flex-1 ml-1"
            />
          ) : (
            <VolumeControl
              value={masterVolume}
              onChange={setMasterVolume}
              onToggleMute={() => setMasterVolume(masterVolume === 0 ? 75 : 0)}
              className="flex-1 ml-1"
            />
          )}
        </div>
      </div>

      {/* ─── View switcher ───────────────────────────────────────── */}
      <div className="px-3 pt-3 pb-2 flex flex-col gap-2 shrink-0">
        <FilterChips
          label="Sound view"
          options={viewOptions}
          value={viewMode}
          onChange={(id) => setViewMode(id as MixerView)}
          fill
        />
        {viewMode === "soundscapes" ? (
          <FilterChips
            label="Sound categories"
            options={categoryOptions}
            value={selectedCategory}
            onChange={setSelectedCategory}
            className="self-start"
          />
        ) : null}
      </div>

      {/* ─── Content ─────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 pb-3">
        {viewMode === "soundscapes" ? (
          <>
          <ul className="flex flex-col gap-0.5">
            {filteredTracks.map((track) => {
              const isCurrent = activeTrack?.id === track.id && !isCustomActive;
              const isCurrentlyPlaying = isCurrent && isPlaying;

              return (
                <li key={track.id}>
                  <button
                    type="button"
                    onClick={() => playSoundscape(track)}
                    aria-pressed={isCurrentlyPlaying}
                    aria-label={`${isCurrentlyPlaying ? "Pause" : "Play"} ${track.title}`}
                    className={`${s.trackRow} ${isCurrent ? s.trackRowCurrent : ""}`}
                  >
                    <span className={`${s.glyph} ${isCurrentlyPlaying ? s.glyphOn : ""}`} aria-hidden="true">
                      {isCurrentlyPlaying ? (
                        <LevelBars levels={frequencyData} active count={3} height={12} />
                      ) : (
                        <PlayPauseIcon playing={false} className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={s.trackName}>{track.title}</span>
                      <span className={s.trackSub}>
                        {[categoryLabel(track.category), track.frequency].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <WorldSoundList
            onStart={() => {
              if (isPlaying) acoustics.pause();
              if (customAudio.isPlaying) customAudio.pause();
            }}
          />
          </>
        ) : viewMode === "custom" ? (
          <div className="flex flex-col gap-2 h-full">
            {/* Hidden file input for quick direct import */}
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/mp3,audio/mpeg,audio/wav,audio/ogg,audio/aac,audio/m4a,audio/webm,.mp3,.wav,.ogg,.aac,.m4a,.webm"
              className="hidden"
              onChange={handleFileChange}
              aria-label="Choose audio file to import"
            />

            {importError && (
              <div className={s.alert} role="alert">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />
                <span className="min-w-0">{importError}</span>
              </div>
            )}

            {customAudio.library.length === 0 ? (
              <div className={`${s.empty} flex-1`}>
                <span className={s.art} aria-hidden="true">
                  <FileAudio className="w-6 h-6" />
                </span>
                <h3 className={`${s.title} text-base`}>No audio yet</h3>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importLoading}
                  className={s.primaryBtn}
                >
                  {importLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Upload className="w-3.5 h-3.5" aria-hidden />
                  )}
                  <span>Import audio</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 px-1">
                  <h3 className={s.eyebrow}>
                    On this device <span className={s.chipCount}>{customAudio.library.length}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={importLoading}
                    className={s.ghostBtn}
                    title="Import audio from device"
                  >
                    {importLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" aria-hidden />
                    ) : (
                      <Upload className="w-3 h-3" aria-hidden />
                    )}
                    <span>Import audio</span>
                  </button>
                </div>
                <ul className="flex flex-col gap-0.5">
                  {customAudio.library.map((entry) => {
                    const isCurrent = customAudio.activeTrackId === entry.id;
                    const isCurrentlyPlaying = isCurrent && customAudio.isPlaying;

                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => playCustom(entry.id)}
                          aria-pressed={isCurrentlyPlaying}
                          aria-label={`${isCurrentlyPlaying ? "Pause" : "Play"} ${entry.title}`}
                          className={`${s.trackRow} ${isCurrent ? s.trackRowCurrent : ""}`}
                        >
                          <span className={`${s.glyph} ${isCurrentlyPlaying ? s.glyphOn : ""}`} aria-hidden="true">
                            {isCurrentlyPlaying ? (
                              <LevelBars levels={customLevels} active count={3} height={12} />
                            ) : (
                              <PlayPauseIcon playing={false} className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span className={s.trackName}>{entry.title}</span>
                              <span className={s.tag}>{getFormatChip(entry.originalFilename, entry.mimeType)}</span>
                            </span>
                            <span className={s.trackSub}>
                              {formatTime(entry.duration)} · {formatBytes(entry.sizeBytes)}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        ) : (
          <AmbientMixer layerVolumes={layerVolumes} setLayerVolume={setLayerVolume} />
        )}
      </div>
    </div>
  );
}
