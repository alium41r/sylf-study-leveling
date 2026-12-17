"use client";

import React, { useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Calendar,
  Check,
  Image as ImageIcon,
  Plus,
  Share2,
  Smile,
  Type,
  Users,
  X,
} from "lucide-react";
import { fadeVariants, tabContentVariants, tapPress } from "@/lib/motion";
import {
  STORY_BACKGROUNDS,
  type StoryEventRef,
  type StoryKind,
  type StudyServer,
} from "@/lib/social-rooms";
import { MotionRoomsDialog } from "./ServerModal";
import styles from "./RoomsModals.module.css";

const STORY_EMOJIS = [
  "🔥",
  "✨",
  "📚",
  "🎧",
  "☕",
  "🧠",
  "🎯",
  "⚡",
  "🚀",
  "💜",
  "🌙",
  "🏆",
  "📝",
  "💪",
  "🎉",
  "🙌",
  "👀",
  "🫶",
];

/**
 * Downscales an image file in the browser via `<canvas>` to WebP with max dimension `maxDim`.
 */
export function downscaleImageToWebp(file: File, maxDim = 720): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Please choose an image file."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image."));
    reader.onload = (ev) => {
      const rawUrl = ev.target?.result;
      if (typeof rawUrl !== "string") {
        reject(new Error("Could not read image."));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.max(1, Math.round((height * maxDim) / width));
            width = maxDim;
          } else {
            width = Math.max(1, Math.round((width * maxDim) / height));
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL("image/webp", 0.85));
        } catch {
          resolve(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export interface StoryDraftInput {
  kind: StoryKind;
  imageDataUrl?: string;
  caption?: string;
  textBody?: string;
  backgroundHex?: string;
  eventRef?: StoryEventRef;
  audience: "friends" | "server" | "public";
  shareToPeople: boolean;
  targetServerIds: string[];
}

export interface StoryModalProps {
  open?: boolean;
  initialTab?: StoryKind;
  servers?: StudyServer[];
  events?: StoryEventRef[];
  onClose: () => void;
  onShare: (draft: StoryDraftInput) => void | Promise<void | boolean>;
}

const STORY_TABS: ReadonlyArray<{
  id: StoryKind;
  label: string;
  Icon: React.ComponentType<{ size?: number }>;
}> = [
  { id: "picture", label: "Picture", Icon: ImageIcon },
  { id: "text", label: "Text", Icon: Type },
  { id: "event", label: "Share", Icon: Share2 },
];

export function StoryModal({
  open = true,
  initialTab = "picture",
  servers = [],
  events = [],
  onClose,
  onShare,
}: StoryModalProps) {
  const titleId = useId();

  return (
    <MotionRoomsDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className={styles.dialogLg}
    >
      <StoryModalBody
        key={open ? `open:${initialTab}` : "closed"}
        titleId={titleId}
        initialTab={initialTab}
        servers={servers}
        events={events}
        onClose={onClose}
        onShare={onShare}
      />
    </MotionRoomsDialog>
  );
}

function StoryModalBody({
  titleId,
  initialTab,
  servers,
  events,
  onClose,
  onShare,
}: {
  titleId: string;
  initialTab: StoryKind;
  servers: StudyServer[];
  events: StoryEventRef[];
  onClose: () => void;
  onShare: (draft: StoryDraftInput) => void | Promise<void | boolean>;
}) {
  const reducedMotion = useReducedMotion() ?? false;
  const captionInputId = useId();
  const quickEventInputId = useId();
  const popoverId = useId();

  const [tab, setTab] = useState<StoryKind>(initialTab);
  const [imageDataUrl, setImageDataUrl] = useState<string>("");
  const [pictureCaption, setPictureCaption] = useState("");
  const [textBody, setTextBody] = useState("");
  const [shareCaption, setShareCaption] = useState("");
  const [backgroundHex, setBackgroundHex] = useState<string>(STORY_BACKGROUNDS[1].hex);
  const [selectedEventId, setSelectedEventId] = useState<string>(events[0]?.id ?? "");
  const [useQuickEvent, setUseQuickEvent] = useState(false);
  const [quickEventTitle, setQuickEventTitle] = useState("");
  const [quickEventId] = useState(() => `quick_${Date.now().toString(36)}`);
  const [shareToPeople, setShareToPeople] = useState(true);
  const [selectedServerIds, setSelectedServerIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number }>({
    top: 120,
    left: 120,
  });
  const [fallbackEmojiOpen, setFallbackEmojiOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const emojiPopoverRef = useRef<HTMLDivElement | null>(null);

  const activeBackground = useMemo(
    () =>
      STORY_BACKGROUNDS.find((bg) => bg.hex.toLowerCase() === backgroundHex.toLowerCase()) ??
      STORY_BACKGROUNDS[1],
    [backgroundHex]
  );

  const selectedEvent = useMemo(
    () => events.find((ev) => ev.id === selectedEventId) ?? events[0] ?? null,
    [events, selectedEventId]
  );

  const resolvedEventRef: StoryEventRef | undefined = useMemo(() => {
    if (useQuickEvent) {
      const trimmed = quickEventTitle.trim();
      if (!trimmed) return undefined;
      return {
        id: quickEventId,
        title: trimmed,
        startsAt: "Now",
        kind: "study-session",
      };
    }
    return selectedEvent ?? undefined;
  }, [useQuickEvent, quickEventTitle, quickEventId, selectedEvent]);

  const handleChoosePicture = async (file: File) => {
    setError(null);
    try {
      const dataUrl = await downscaleImageToWebp(file, 720);
      setImageDataUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process image.");
    }
  };

  const toggleServer = (serverId: string) => {
    setSelectedServerIds((prev) =>
      prev.includes(serverId) ? prev.filter((id) => id !== serverId) : [...prev, serverId]
    );
  };

  const openEmojiPopover = (triggerEl: HTMLElement) => {
    const rect = triggerEl.getBoundingClientRect();
    const popWidth = 236;
    const popHeight = 140;
    const left = Math.max(
      12,
      Math.min(window.innerWidth - popWidth - 12, rect.right - popWidth)
    );
    const top = Math.max(
      12,
      Math.min(window.innerHeight - popHeight - 12, rect.bottom + 8)
    );
    setPopoverCoords({ top, left });

    const pop = emojiPopoverRef.current as (HTMLDivElement & {
      togglePopover?: () => void;
      showPopover?: () => void;
    }) | null;
    if (pop && typeof pop.togglePopover === "function") {
      pop.togglePopover();
    } else {
      setFallbackEmojiOpen((prev) => !prev);
    }
  };

  const insertEmoji = (emoji: string) => {
    if (tab === "picture") {
      setPictureCaption((prev) => `${prev}${emoji}`.slice(0, 280));
    } else if (tab === "text") {
      setTextBody((prev) => `${prev}${emoji}`.slice(0, 600));
    } else {
      setShareCaption((prev) => `${prev}${emoji}`.slice(0, 280));
    }
    const pop = emojiPopoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (pop && typeof pop.hidePopover === "function") {
      try {
        pop.hidePopover();
      } catch {
        // ignore if already closed
      }
    }
    setFallbackEmojiOpen(false);
  };

  const hasAudience = shareToPeople || selectedServerIds.length > 0;
  const hasContent =
    tab === "picture"
      ? imageDataUrl.length > 0
      : tab === "text"
        ? textBody.trim().length > 0
        : Boolean(resolvedEventRef);

  const canShare = hasAudience && hasContent && !busy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canShare) return;
    setBusy(true);
    setError(null);

    const audience: StoryDraftInput["audience"] =
      shareToPeople && selectedServerIds.length > 0
        ? "public"
        : selectedServerIds.length > 0
          ? "server"
          : "friends";

    const draft: StoryDraftInput = {
      kind: tab,
      ...(tab === "picture"
        ? {
            imageDataUrl,
            ...(pictureCaption.trim() ? { caption: pictureCaption.trim() } : {}),
          }
        : tab === "text"
          ? {
              textBody: textBody.trim(),
              backgroundHex: activeBackground.hex,
            }
          : {
              eventRef: resolvedEventRef,
              backgroundHex: activeBackground.hex,
              ...(shareCaption.trim() ? { caption: shareCaption.trim() } : {}),
            }),
      audience,
      shareToPeople,
      targetServerIds: selectedServerIds,
    };

    try {
      const res = await onShare(draft);
      if (res !== false) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share story.");
    } finally {
      setBusy(false);
    }
  };

  return (
      <form onSubmit={handleSubmit}>
        <div className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            New story
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.storyGrid}>
          {/* Left column: 9:16 Live Preview */}
          <div
            className={styles.storyPreviewCard}
            style={
              tab === "text" || tab === "event"
                ? { background: activeBackground.cssGradient }
                : undefined
            }
          >
            {tab === "picture" &&
              (imageDataUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageDataUrl}
                    alt="Story preview"
                    className={styles.storyPictureImg}
                  />
                  {pictureCaption.trim() && (
                    <div className={styles.storyPictureCaption}>
                      {pictureCaption.trim()}
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className={styles.storyEmptyBtn}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImageIcon size={28} />
                  <span>Choose a picture</span>
                </button>
              ))}

            {tab === "text" && (
              <div className={styles.storyTextEditorWrap}>
                <textarea
                  aria-label="Story text"
                  className={styles.storyInlineTextarea}
                  placeholder="Type something"
                  value={textBody}
                  maxLength={600}
                  rows={5}
                  onChange={(e) => setTextBody(e.target.value)}
                  autoFocus
                />
              </div>
            )}

            {tab === "event" && (
              <div className={styles.storyTextEditorWrap}>
                <textarea
                  aria-label="Shared event caption"
                  className={styles.storyShareCaptionInput}
                  placeholder="Add a caption"
                  value={shareCaption}
                  maxLength={280}
                  rows={2}
                  onChange={(e) => setShareCaption(e.target.value)}
                />
                <div className={styles.sharedEventCard}>
                  <Calendar size={18} />
                  <span className={styles.sharedEventTitle}>
                    {resolvedEventRef?.title || "A shared event"}
                  </span>
                  {resolvedEventRef && (
                    <span className={styles.sharedEventMeta}>
                      {resolvedEventRef.startsAt}
                      {resolvedEventRef.location ? ` · ${resolvedEventRef.location}` : ""}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right column: Mode & Controls */}
          <div className={styles.storyControlsCol}>
            <div className={styles.segmentedBar} role="tablist" aria-label="Story type">
              {STORY_TABS.map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <motion.button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    whileTap={reducedMotion ? undefined : tapPress}
                    className={
                      active
                        ? `${styles.segmentBtn} ${styles.segmentBtnActive}`
                        : styles.segmentBtn
                    }
                    onClick={() => setTab(id)}
                  >
                    <Icon size={15} />
                    <span>{label}</span>
                  </motion.button>
                );
              })}
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                variants={reducedMotion ? fadeVariants : tabContentVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="flex flex-col gap-3.5"
              >
            {tab === "picture" && (
              <>
                <div className={styles.emblemActions}>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Plus size={15} />
                    {imageDataUrl ? "Change picture" : "Choose a picture"}
                  </button>
                  {imageDataUrl && (
                    <button
                      type="button"
                      className={styles.btnGhostSmall}
                      onClick={() => setImageDataUrl("")}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className={styles.field}>
                  <label htmlFor={captionInputId} className={styles.label}>
                    Caption
                  </label>
                  <div className={styles.captionRow}>
                    <input
                      id={captionInputId}
                      type="text"
                      className={styles.input}
                      placeholder="Add a caption"
                      value={pictureCaption}
                      maxLength={280}
                      onChange={(e) => setPictureCaption(e.target.value)}
                    />
                    <button
                      type="button"
                      className={styles.emojiTrigger}
                      aria-label="Insert emoji"
                      aria-controls={popoverId}
                      onClick={(e) => openEmojiPopover(e.currentTarget)}
                    >
                      <Smile size={18} />
                    </button>
                  </div>
                </div>
              </>
            )}

            {tab === "event" && (
              <div className={styles.field}>
                <div className={styles.labelRow}>
                  <span className={styles.label}>Pick an event</span>
                  <button
                    type="button"
                    className={styles.btnGhostSmall}
                    onClick={() => {
                      setUseQuickEvent((prev) => !prev);
                      if (!useQuickEvent) setSelectedEventId("");
                    }}
                  >
                    {useQuickEvent ? "Upcoming events" : "Quick study session"}
                  </button>
                </div>

                {useQuickEvent ? (
                  <input
                    id={quickEventInputId}
                    type="text"
                    className={styles.input}
                    placeholder="e.g. Late-night calculus sprint"
                    value={quickEventTitle}
                    maxLength={80}
                    onChange={(e) => setQuickEventTitle(e.target.value)}
                    autoFocus
                  />
                ) : events.length === 0 ? (
                  <p className={styles.helper}>No upcoming events to share.</p>
                ) : (
                  <div className={styles.eventList}>
                    {events.map((ev) => {
                      const active = ev.id === selectedEventId;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          className={
                            active
                              ? `${styles.eventOption} ${styles.eventOptionActive}`
                              : styles.eventOption
                          }
                          onClick={() => {
                            setUseQuickEvent(false);
                            setSelectedEventId(ev.id);
                          }}
                        >
                          <span>{ev.title}</span>
                          <span className={styles.sharedEventMeta}>{ev.startsAt}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {(tab === "text" || tab === "event") && (
              <div className={styles.field}>
                <div className={styles.labelRow}>
                  <span className={styles.label}>Colour</span>
                  <button
                    type="button"
                    className={styles.emojiTrigger}
                    aria-label="Insert emoji"
                    aria-controls={popoverId}
                    onClick={(e) => openEmojiPopover(e.currentTarget)}
                  >
                    <Smile size={18} />
                  </button>
                </div>
                <div className={styles.swatchRow} role="radiogroup" aria-label="Story background colour">
                  {STORY_BACKGROUNDS.map((bg) => {
                    const selected = activeBackground.hex === bg.hex;
                    return (
                      <motion.button
                        key={bg.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={bg.id}
                        whileTap={reducedMotion ? undefined : tapPress}
                        className={
                          selected
                            ? `${styles.swatchBtn} ${styles.swatchBtnActive}`
                            : styles.swatchBtn
                        }
                        style={{ background: bg.cssGradient }}
                        onClick={() => setBackgroundHex(bg.hex)}
                      />
                    );
                  })}
                </div>
              </div>
            )}
              </motion.div>
            </AnimatePresence>

            <div className={styles.field}>
              <span className={styles.label}>Share to</span>
              <div className={styles.shareToList}>
                <label className={styles.shareToRow}>
                  <span className={styles.shareToLeft}>
                    <span className={styles.shareToBadge}>
                      <Users size={14} />
                    </span>
                    <span className={styles.shareToLabel}>Your people</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={shareToPeople}
                    onChange={(e) => setShareToPeople(e.target.checked)}
                    hidden
                  />
                  <span
                    className={
                      shareToPeople
                        ? `${styles.checkboxBox} ${styles.checkboxBoxChecked}`
                        : styles.checkboxBox
                    }
                    aria-hidden="true"
                  >
                    {shareToPeople && <Check size={12} strokeWidth={3} />}
                  </span>
                </label>

                {servers.map((srv) => {
                  const checked = selectedServerIds.includes(srv.id);
                  return (
                    <label key={srv.id} className={styles.shareToRow}>
                      <span className={styles.shareToLeft}>
                        <span
                          className={styles.shareToBadge}
                          style={
                            srv.accentHex ? { background: srv.accentHex } : undefined
                          }
                        >
                          {srv.icon || srv.name.charAt(0).toUpperCase()}
                        </span>
                        <span className={styles.shareToLabel}>{srv.name}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleServer(srv.id)}
                        hidden
                      />
                      <span
                        className={
                          checked
                            ? `${styles.checkboxBox} ${styles.checkboxBoxChecked}`
                            : styles.checkboxBox
                        }
                        aria-hidden="true"
                      >
                        {checked && <Check size={12} strokeWidth={3} />}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {error && (
              <p className={styles.errorText} role="alert">
                {error}
              </p>
            )}

            <div className={styles.storyFooter}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.btnPrimary}
                disabled={!canShare}
              >
                Share
              </button>
            </div>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleChoosePicture(file);
            e.target.value = "";
          }}
        />

        <div
          id={popoverId}
          ref={emojiPopoverRef}
          popover="auto"
          className={styles.emojiPopover}
          style={{
            top: `${popoverCoords.top}px`,
            left: `${popoverCoords.left}px`,
            ...(fallbackEmojiOpen ? { display: "block" } : {}),
          }}
        >
          <div className={styles.emojiGrid}>
            {STORY_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className={styles.emojiCell}
                onClick={() => insertEmoji(emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      </form>
  );
}
