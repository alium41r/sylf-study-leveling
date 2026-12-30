"use client";

/**
 * The sounds a person imports on this device: the library (import, search, play, seek, restart, loop, rename, delete)
 * shown in System Hub → Collection → Audio, and the pieces the timer's audio mixer shares with it (SeekBar,
 * PlaybackTimeDisplay and the format helpers).
 */

import React, { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useCustomAudio } from "@/app/components/CustomAudioContext";
import {
  LevelBars,
  PlayPauseIcon,
  fillPercent,
  soundStyles as s,
  useCustomAudioLevels,
} from "@/app/components/acoustics/SoundControls";
import {
  Upload,
  Pencil,
  Trash2,
  AlertCircle,
  Check,
  X,
  Loader2,
  FileAudio,
  Search,
  Repeat,
  RotateCcw,
} from "lucide-react";

// ─── Format helpers ────────────────────────────────────────────

export function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getFormatChip(filename: string, mime: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot >= 0) {
    const ext = filename.slice(dot + 1).toUpperCase();
    if (["MP3", "M4A", "WAV", "OGG", "WEBM", "AAC"].includes(ext)) {
      return ext;
    }
  }
  if (mime.includes("mpeg") || mime.includes("mp3")) return "MP3";
  if (mime.includes("mp4") || mime.includes("m4a")) return "M4A";
  if (mime.includes("wav")) return "WAV";
  if (mime.includes("ogg")) return "OGG";
  if (mime.includes("webm")) return "WEBM";
  return "AUDIO";
}

// ─── Playback Time Display (subscribes to RAF, no context re-renders) ──

export function PlaybackTimeDisplay({
  subscribeToTime,
  getCurrentTime,
  duration,
  isPlaying,
}: {
  subscribeToTime: (cb: (t: number) => void) => () => void;
  getCurrentTime: () => number;
  duration: number;
  isPlaying: boolean;
}) {
  const spanRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (spanRef.current) {
      spanRef.current.textContent = `${formatTime(getCurrentTime())} / ${formatTime(duration)}`;
    }

    const unsub = subscribeToTime((t) => {
      if (spanRef.current) {
        spanRef.current.textContent = `${formatTime(t)} / ${formatTime(duration)}`;
      }
    });
    return unsub;
  }, [subscribeToTime, getCurrentTime, duration, isPlaying]);

  return (
    <span
      ref={spanRef}
      className={s.numeric}
      aria-live="off"
    >
      {formatTime(getCurrentTime())} / {formatTime(duration)}
    </span>
  );
}

// ─── Seek Bar (subscribes to RAF, handles drag + keyboard/click) ──

export function SeekBar({
  subscribeToTime,
  getCurrentTime,
  duration,
  onSeek,
}: {
  subscribeToTime: (cb: (t: number) => void) => () => void;
  getCurrentTime: () => number;
  duration: number;
  onSeek: (time: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isDraggingRef = useRef(false);

  const paint = useCallback(
    (t: number) => {
      const input = inputRef.current;
      if (!input) return;
      input.style.setProperty("--fill", fillPercent(t, 0, duration || 0));
      input.setAttribute("aria-valuetext", `${formatTime(t)} of ${formatTime(duration)}`);
    },
    [duration]
  );

  useEffect(() => {
    if (inputRef.current && !isDraggingRef.current) {
      const t = getCurrentTime();
      inputRef.current.value = String(t);
      paint(t);
    }

    const unsub = subscribeToTime((t) => {
      if (inputRef.current && !isDraggingRef.current) {
        inputRef.current.value = String(t);
        paint(t);
      }
    });
    return unsub;
  }, [subscribeToTime, getCurrentTime, duration, paint]);

  return (
    <input
      ref={inputRef}
      type="range"
      min="0"
      max={duration || 0}
      step="0.1"
      defaultValue={0}
      onPointerDown={() => {
        isDraggingRef.current = true;
      }}
      onPointerUp={() => {
        isDraggingRef.current = false;
        if (inputRef.current) {
          onSeek(Number(inputRef.current.value));
        }
      }}
      onChange={(e) => {
        paint(Number(e.target.value));
        // Direct click or keyboard arrow seeking
        if (!isDraggingRef.current) {
          onSeek(Number(e.target.value));
        }
      }}
      className={s.range}
      aria-label="Seek position in track"
    />
  );
}

// ─── Library ─────────────────────────────────────────────

export function CustomAudioLibrary() {
  const {
    library,
    activeTrackId,
    isPlaying,
    isLoading,
    error,
    importFile,
    playTrack,
    togglePlay,
    renameTrack,
    removeTrack,
    activeEntry,
    duration,
    loop,
    seek,
    restart,
    toggleLoop,
    subscribeToTime,
    getCurrentTime,
  } = useCustomAudio();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Total library storage footprint
  const totalSizeBytes = useMemo(
    () => library.reduce((sum, e) => sum + e.sizeBytes, 0),
    [library]
  );

  // Filtered library
  const filteredLibrary = useMemo(() => {
    if (!searchQuery.trim()) return library;
    const q = searchQuery.toLowerCase();
    return library.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.originalFilename.toLowerCase().includes(q)
    );
  }, [library, searchQuery]);

  // Recently Added (top 3 newest tracks, excluding single-item libraries)
  const recentlyAdded = useMemo(() => {
    if (library.length < 2) return [];
    return library.slice(0, 3);
  }, [library]);

  // ─── Import handler ──────────────────────────────────────────

  const handleImportClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setImportError(null);
      const result = await importFile(file);
      if (!result.success) {
        setImportError(result.error || "Import failed.");
      }

      // Reset file input so the same file can be re-selected
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    },
    [importFile]
  );

  // ─── Rename handlers ─────────────────────────────────────────

  const startRename = useCallback((id: string, currentTitle: string) => {
    setConfirmDeleteId(null);
    setRenamingId(id);
    setRenameValue(currentTitle);
  }, []);

  const confirmRename = useCallback(async () => {
    if (renamingId && renameValue.trim()) {
      await renameTrack(renamingId, renameValue);
    }
    setRenamingId(null);
    setRenameValue("");
  }, [renamingId, renameValue, renameTrack]);

  const cancelRename = useCallback(() => {
    setRenamingId(null);
    setRenameValue("");
  }, []);

  // ─── Delete handlers ─────────────────────────────────────────

  const startDelete = useCallback((id: string) => {
    setRenamingId(null);
    setConfirmDeleteId(id);
  }, []);

  const confirmDelete = useCallback(
    async (id: string) => {
      await removeTrack(id);
      setConfirmDeleteId(null);
    },
    [removeTrack]
  );

  const cancelDelete = useCallback(() => {
    setConfirmDeleteId(null);
  }, []);

  const playingLevels = useCustomAudioLevels(isPlaying);

  const toggleEntry = (id: string) => {
    if (id === activeTrackId) {
      togglePlay();
    } else {
      playTrack(id);
    }
  };

  // ─── Render ───────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-4 w-full min-w-0" role="region" aria-label="My audio">
      {/* Hidden file input supporting Android SAF and Web file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp3,.m4a,.aac,.wav,.ogg,.webm,audio/*"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Choose audio file to import"
      />

      {/* ─── Action bar ──────────────────────────────────────────── */}
      {library.length > 0 ? (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className={s.meta}>
            <span className={s.numeric}>{library.length}</span> {library.length === 1 ? "track" : "tracks"}
            <span aria-hidden="true"> · </span>
            <span className={s.numeric}>{formatBytes(totalSizeBytes)}</span>
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            {library.length > 4 && (
              <div className="relative w-[200px] max-w-full">
                <Search
                  className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter"
                  className={`${s.textInput} ${s.textInputSearch}`}
                  aria-label="Filter library tracks"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary p-0.5"
                    aria-label="Clear filter"
                  >
                    <X className="w-3 h-3" aria-hidden />
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={handleImportClick}
              disabled={isLoading}
              className={s.primaryBtn}
              aria-label="Import audio file from device"
            >
              {isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden />
              ) : (
                <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden />
              )}
              <span>{isLoading ? "Importing…" : "Import"}</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* ─── Error Notification ─────────────────────────────────── */}
      <AnimatePresence>
        {(importError || error) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className={s.alert}
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-px" aria-hidden />
            <p className="flex-1 min-w-0">{importError || error}</p>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="shrink-0 p-0.5 opacity-80 hover:opacity-100"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" aria-hidden />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Current track ──────────────────────────────────────── */}
      {activeEntry && (
        <div className={`${s.panel} p-3 flex flex-col gap-2`} role="group" aria-label="Current track">
          <div className="flex items-center gap-1 min-w-0">
            <span className={`${s.trackName} flex-1 min-w-0`} title={activeEntry.title}>
              {activeEntry.title}
            </span>
            <button type="button" onClick={restart} className={s.iconBtn} aria-label="Restart track" title="Restart track">
              <RotateCcw className="w-4 h-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={toggleLoop}
              className={s.iconBtn}
              aria-pressed={loop}
              aria-label="Loop track"
              title={loop ? "Loop on" : "Loop off"}
            >
              <Repeat className="w-4 h-4" aria-hidden />
            </button>
          </div>
          <div className="flex items-center gap-3 min-w-0">
            <SeekBar
              subscribeToTime={subscribeToTime}
              getCurrentTime={getCurrentTime}
              duration={duration || activeEntry.duration}
              onSeek={seek}
            />
            <span className="shrink-0">
              <PlaybackTimeDisplay
                subscribeToTime={subscribeToTime}
                getCurrentTime={getCurrentTime}
                duration={duration || activeEntry.duration}
                isPlaying={isPlaying}
              />
            </span>
          </div>
        </div>
      )}

      {/* ─── Recently Added (Fast Access) ───────────────────────── */}
      {recentlyAdded.length > 0 && !searchQuery && (
        <div className="flex flex-col gap-2">
          <h3 className={`${s.eyebrow} px-1`}>Recently added</h3>
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {recentlyAdded.map((entry) => {
              const isActive = entry.id === activeTrackId;
              const isCurrentlyPlaying = isActive && isPlaying;

              return (
                <li key={`recent-${entry.id}`} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleEntry(entry.id)}
                    aria-pressed={isCurrentlyPlaying}
                    aria-label={isCurrentlyPlaying ? `Pause ${entry.title}` : `Play ${entry.title}`}
                    className={`${s.trackRow} ${s.trackTile} ${isActive ? s.trackRowCurrent : ""}`}
                  >
                    <span className={`${s.glyph} ${isCurrentlyPlaying ? s.glyphOn : ""}`} aria-hidden="true">
                      <PlayPauseIcon playing={isCurrentlyPlaying} className="w-3.5 h-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={s.trackName} title={entry.title}>
                        {entry.title}
                      </span>
                      <span className={s.trackSub}>{formatTime(entry.duration)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* ─── Full Library ───────────────────────────────────────── */}
      {library.length === 0 ? (
        /* Empty State */
        <div className={s.empty}>
          <span className={s.art} aria-hidden="true">
            <FileAudio className="w-6 h-6" />
          </span>
          <h3 className={`${s.title} text-lg`}>No audio yet</h3>
          <p className={`${s.meta} max-w-xs`}>MP3, M4A, AAC, WAV, OGG or WebM, up to 100 MB.</p>
          <button
            type="button"
            onClick={handleImportClick}
            disabled={isLoading}
            className={`${s.primaryBtn} mt-1`}
            aria-label="Import your first audio file"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
            ) : (
              <Upload className="w-3.5 h-3.5" aria-hidden />
            )}
            <span>{isLoading ? "Importing…" : "Import audio"}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <h3 className={`${s.eyebrow} px-1`}>
            All tracks <span className={s.chipCount}>{filteredLibrary.length}</span>
          </h3>

          {filteredLibrary.length === 0 ? (
            <p className={`${s.meta} px-1 py-4`}>No tracks match “{searchQuery}”.</p>
          ) : (
            <ul className={`${s.panel} p-1.5 flex flex-col gap-0.5 max-h-[440px] overflow-y-auto`}>
              {filteredLibrary.map((entry) => {
                const isActive = entry.id === activeTrackId;
                const isCurrentlyPlaying = isActive && isPlaying;
                const isRenaming = renamingId === entry.id;
                const isConfirmingDelete = confirmDeleteId === entry.id;

                return (
                  <li key={entry.id} className={`${s.trackRow} group ${isActive ? s.trackRowCurrent : ""}`}>
                    <button
                      type="button"
                      onClick={() => toggleEntry(entry.id)}
                      className={`${s.glyph} ${isCurrentlyPlaying ? s.glyphOn : ""}`}
                      aria-pressed={isCurrentlyPlaying}
                      aria-label={isCurrentlyPlaying ? `Pause ${entry.title}` : `Play ${entry.title}`}
                    >
                      {isCurrentlyPlaying ? (
                        <LevelBars levels={playingLevels} active count={3} height={12} />
                      ) : (
                        <PlayPauseIcon playing={false} className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        /* In-place rename editor */
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") confirmRename();
                              if (e.key === "Escape") cancelRename();
                            }}
                            autoFocus
                            className={`${s.textInput} font-semibold`}
                            aria-label="Rename track title"
                          />
                          <button
                            type="button"
                            onClick={confirmRename}
                            className={s.iconBtn}
                            aria-label="Confirm rename"
                            title="Save"
                          >
                            <Check className="w-4 h-4" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={cancelRename}
                            className={s.iconBtn}
                            aria-label="Cancel rename"
                            title="Cancel"
                          >
                            <X className="w-4 h-4" aria-hidden />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="flex items-center gap-2 min-w-0">
                            <span className={s.trackName} title={entry.title}>
                              {entry.title}
                            </span>
                            <span className={s.tag}>{getFormatChip(entry.originalFilename, entry.mimeType)}</span>
                          </span>
                          <span className={s.trackSub} title={entry.originalFilename}>
                            {formatTime(entry.duration)} · {formatBytes(entry.sizeBytes)}
                            {entry.originalFilename !== entry.title && ` · ${entry.originalFilename}`}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Actions column */}
                    {!isRenaming &&
                      (isConfirmingDelete ? (
                        /* Safe removal confirmation prompt */
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => confirmDelete(entry.id)}
                            className={s.dangerBtn}
                            aria-label={`Confirm delete ${entry.title}`}
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={cancelDelete}
                            className={s.ghostBtn}
                            aria-label="Cancel deletion"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center shrink-0 sm:opacity-60 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => startRename(entry.id, entry.title)}
                            className={s.iconBtn}
                            aria-label={`Rename ${entry.title}`}
                            title="Rename"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => startDelete(entry.id)}
                            className={s.iconBtn}
                            aria-label={`Remove ${entry.title}`}
                            title="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          </button>
                        </div>
                      ))}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <p className="text-[11px] text-center text-text-muted">Stored only on this device.</p>
    </div>
  );
}
