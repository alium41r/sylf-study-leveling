"use client";

import React, { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronRight,
  Flame,
  HeadphoneOff,
  Headphones,
  LayoutGrid,
  Mic,
  MicOff,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  User,
} from "lucide-react";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import {
  DecoratedAvatar,
  ProfileBackgroundLayer,
  ProfileBanner,
  ProfileEffectLayer,
  profileSurfaceTone,
  StatusThoughtBubble,
  StyledDisplayName,
} from "@/app/components/profile/ProfileVisuals";
import {
  compileProfileStyleVars,
  extractProfileStyle,
} from "@/lib/profile-style";
import {
  slotOrientation,
  type PresenceStatus,
  type SlotId,
  type SlotOrientation,
  type WidgetConfig,
} from "@/lib/social-rooms";
import { useSocialRooms } from "./SocialRoomsContext";
import styles from "./RoomsShell.module.css";

// ─── Aloft SylfMark ─────────────────────────────────────────────────────────

export const SylfMark = memo(function SylfMark({
  size = 22,
  color = "currentColor",
}: {
  size?: number;
  color?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 21V11.5" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M12 13.5C7 13.5 3.8 10.4 3 5.5c5 .2 8.4 3 9 8Z" fill={color} />
      <path
        d="M12 10.5c.4-4.3 3.2-7.1 9-7.8-.3 5.1-3.6 8-9 7.8Z"
        stroke={color}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
      <rect
        x={15.6}
        y={15.6}
        width={3.2}
        height={3.2}
        rx={1.6}
        fill="var(--aloft-accent-mote, var(--sr-accent, #7f68ec))"
      />
    </svg>
  );
});

// ─── Presence Helpers ───────────────────────────────────────────────────────

const STATUS_META: Record<
  PresenceStatus,
  { label: string; dotClass: string; color: string }
> = {
  online: { label: "Online", dotClass: styles.presenceOnline, color: "#22c55e" },
  studying: { label: "Studying", dotClass: styles.presenceStudying, color: "var(--sr-accent)" },
  idle: { label: "Idle", dotClass: styles.presenceIdle, color: "#f59e0b" },
  dnd: { label: "Do Not Disturb", dotClass: styles.presenceDnd, color: "#ef4444" },
  invisible: { label: "Invisible", dotClass: styles.presenceInvisible, color: "#8a94aa" },
};

const QUICK_STATUSES: PresenceStatus[] = ["online", "idle", "dnd", "invisible"];

// ─── Hover Tuck Drawer Wrapper ──────────────────────────────────────────────

function hoverEdgeForSlot(slot: SlotId): string {
  if (slot.startsWith("top-")) return styles.hoverTuckTop;
  if (slot.startsWith("bottom-")) return styles.hoverTuckBottom;
  if (slot.startsWith("left-")) return styles.hoverTuckLeft;
  if (slot.startsWith("right-")) return styles.hoverTuckRight;
  return "";
}

export function HoverTuckWrapper({
  config,
  arrangeActive,
  className,
  children,
}: {
  config: WidgetConfig;
  arrangeActive: boolean;
  className?: string;
  children: ReactNode;
}) {
  if (config.show !== "hover" || arrangeActive || config.slot === "channel-bottom") {
    return <>{children}</>;
  }
  const edgeClass = hoverEdgeForSlot(config.slot);
  return <div className={`${styles.hoverTuck} ${edgeClass} ${className ?? ""}`}>{children}</div>;
}

// ─── Dock Widget ────────────────────────────────────────────────────────────

export function DockWidget({
  orientation,
  compact = false,
}: {
  orientation: SlotOrientation;
  compact?: boolean;
}) {
  const {
    servers,
    activeView,
    openFriendsView,
    openServerChannelView,
    setActiveModal,
    arrangeActive,
  } = useSocialRooms();

  const isVertical = orientation === "vertical";
  const isHomeActive = activeView.kind !== "server";

  return (
    <nav
      aria-label="Rooms dock"
      className={`${styles.widgetPill} ${isVertical ? styles.widgetPillVertical : ""} ${
        compact ? styles.widgetPillCompact : ""
      }`}
    >
      <button
        type="button"
        title="Your people & messages"
        aria-label="Your people and messages"
        aria-current={isHomeActive ? "page" : undefined}
        className={`${styles.dockBtn} ${compact ? styles.dockBtnCompact : ""} ${
          isHomeActive ? styles.dockBtnActive : ""
        }`}
        onClick={() => {
          if (!arrangeActive) openFriendsView();
        }}
      >
        <User size={compact ? 16 : 18} strokeWidth={1.8} />
        {isHomeActive && (
          <span
            aria-hidden="true"
            className={isVertical ? styles.markerVertical : styles.markerHorizontal}
          />
        )}
      </button>

      <span
        aria-hidden="true"
        className={isVertical ? styles.dockSeparatorV : styles.dockSeparatorH}
      />

      {servers.map((srv) => {
        const isActive =
          activeView.kind === "server" && activeView.serverId === srv.id;
        const initial = srv.icon?.trim() || srv.name.trim().charAt(0).toUpperCase() || "S";
        return (
          <button
            key={srv.id}
            type="button"
            title={srv.name}
            aria-label={`Open ${srv.name}`}
            aria-current={isActive ? "page" : undefined}
            className={`${styles.dockBtn} ${compact ? styles.dockBtnCompact : ""} ${
              isActive ? styles.dockBtnActive : ""
            }`}
            style={
              srv.accentHex
                ? {
                    borderColor: isActive ? srv.accentHex : undefined,
                  }
                : undefined
            }
            onClick={() => {
              if (!arrangeActive) openServerChannelView(srv.id);
            }}
          >
            <span
              style={{
                fontSize: compact ? "13px" : "14px",
                fontWeight: 700,
                lineHeight: 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: isActive && srv.accentHex ? srv.accentHex : undefined,
              }}
            >
              {srv.isOfficial || srv.icon === "sylf" ? (
                <SylfMark size={compact ? 15 : 18} />
              ) : (
                initial
              )}
            </span>
            {isActive && (
              <span
                aria-hidden="true"
                className={isVertical ? styles.markerVertical : styles.markerHorizontal}
              />
            )}
          </button>
        );
      })}

      <button
        type="button"
        title="Create or join a server"
        aria-label="Create or join a server"
        className={`${styles.dockAddBtn} ${compact ? styles.dockAddBtnCompact : ""}`}
        onClick={() => {
          if (!arrangeActive) {
            setActiveModal({ kind: "create-server", initialTab: "fresh" });
          }
        }}
      >
        <Plus size={compact ? 15 : 17} strokeWidth={1.9} />
      </button>
    </nav>
  );
}

// ─── User Profile Popover (frame_038) ───────────────────────────────────────

export function UserProfilePopover({
  anchorRect,
  onClose,
}: {
  anchorRect: DOMRect | null;
  onClose: () => void;
}) {
  const {
    user,
    profileCard,
    updateProfileCard,
    openSettings,
    setArrangeActive,
  } = useSocialRooms();
  const { openProfile } = useProfileModal();

  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popRef.current?.contains(target)) return;
      if (target.closest("[data-you-avatar-trigger]")) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const pos = useMemo(() => {
    const width = 296;
    const estHeight = 400;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;

    if (!anchorRect) {
      return { left: 20, top: Math.max(16, vh - estHeight - 24), tuckClass: styles.tuckBottomLeft };
    }

    const placeAbove = anchorRect.top > estHeight + 24;
    const top = placeAbove
      ? Math.max(12, Math.round(anchorRect.top - estHeight - 10))
      : Math.max(12, Math.min(vh - estHeight - 12, Math.round(anchorRect.bottom + 10)));

    const preferRightEdge = anchorRect.left > vw / 2;
    const left = preferRightEdge
      ? Math.max(12, Math.min(vw - width - 12, Math.round(anchorRect.right - width)))
      : Math.max(12, Math.min(vw - width - 12, Math.round(anchorRect.left)));

    const tuckClass = placeAbove
      ? preferRightEdge
        ? styles.tuckBottomRight
        : styles.tuckBottomLeft
      : preferRightEdge
        ? styles.tuckTopRight
        : styles.tuckTopLeft;

    return { left, top, tuckClass };
  }, [anchorRect]);

  const effectiveStatus: PresenceStatus =
    user?.activeSessionStartedAt && profileCard.status === "online"
      ? "studying"
      : profileCard.status;
  const statusMeta = STATUS_META[effectiveStatus];

  const profileStyle = useMemo(() => {
    const extracted = extractProfileStyle(user?.characterConfig);
    if (
      extracted.presetId === "default-aloft" &&
      extracted.primaryColor === "#201b38" &&
      (profileCard.topColor || profileCard.bottomColor)
    ) {
      return {
        ...extracted,
        primaryColor: profileCard.topColor ?? extracted.primaryColor,
        secondaryColor: profileCard.bottomColor ?? extracted.secondaryColor,
        bannerGradient: {
          ...extracted.bannerGradient,
          from: profileCard.topColor ?? extracted.bannerGradient.from,
          to: profileCard.bottomColor ?? extracted.bannerGradient.to,
        },
      };
    }
    return extracted;
  }, [user?.characterConfig, profileCard.topColor, profileCard.bottomColor]);

  const profileVars = useMemo(
    () => compileProfileStyleVars(profileStyle),
    [profileStyle]
  );

  const username = user?.username || "sylf";
  const displayName = user?.name || username;
  const thoughtText = profileStyle.statusText || profileCard.customStatusText;

  return (
    <div
      ref={popRef}
      role="dialog"
      aria-label="Your profile card"
      className={`${styles.tuckedPopover} ${styles.profilePopover} ${pos.tuckClass}`}
      style={{
        ...(profileVars as React.CSSProperties),
        width: "296px",
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        background: "var(--ps-surface-bg, var(--sr-plane))",
        color: "var(--ps-ink, var(--sr-ink))",
      }}
    >
      <ProfileBackgroundLayer style={profileStyle} />
      <ProfileEffectLayer effect={profileStyle.profileEffect} density={profileStyle.effectDensity} surface={profileSurfaceTone(profileStyle)} accent={profileStyle.accentColor ?? profileStyle.nameColor} />

      <div style={{ position: "relative", zIndex: 2 }}>
        <ProfileBanner bannerUrl={user?.bannerUrl} style={profileStyle} height={72} />

        <div
          className={styles.profileBody}
          style={{ background: "transparent", position: "relative" }}
        >
          <button
            type="button"
            title="Customize profile"
            aria-label="Customize profile"
            className={styles.profileEditBtn}
            onClick={() => {
              onClose();
              openProfile(username, { mode: "customize" });
            }}
          >
            <Pencil size={14} />
          </button>

          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 10,
              marginTop: -28,
            }}
          >
            <div style={{ padding: 3, flexShrink: 0 }}>
              <DecoratedAvatar
                avatarUrl={user?.avatarUrl}
                name={user?.name}
                username={user?.username}
                size={54}
                style={profileStyle}
                presence={effectiveStatus}
                plate
                plateWidth={3}
              />
            </div>

            {(profileStyle.statusEmoji || thoughtText) && (
              <div style={{ paddingBottom: 4, minWidth: 0 }}>
                <StatusThoughtBubble
                  emoji={profileStyle.statusEmoji}
                  text={thoughtText}
                  compact
                />
              </div>
            )}
          </div>

          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 18, lineHeight: 1.15 }}>
              <StyledDisplayName
                name={displayName}
                style={profileStyle}
                tagSize="sm"
              />
            </div>
            <div
              style={{
                fontSize: 12.5,
                color: "var(--ps-ink-muted, var(--sr-ink-faint))",
                marginTop: 2,
                display: "flex",
                alignItems: "center",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              <span>@{username}</span>
              {profileStyle.pronouns && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{profileStyle.pronouns}</span>
                </>
              )}
            </div>
          </div>

          {/* Inline status switcher */}
          <div
            className={styles.statusBar}
            style={{
              background: "var(--ps-pill-bg, var(--sr-raised))",
              borderColor: "var(--ps-line, var(--sr-line))",
              color: "var(--ps-ink, var(--sr-ink))",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 999,
                  background: statusMeta.color,
                  display: "inline-block",
                }}
              />
              {statusMeta.label}
            </span>

            <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              {QUICK_STATUSES.map((st) => {
                const meta = STATUS_META[st];
                const active = profileCard.status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    title={meta.label}
                    aria-label={`Set status to ${meta.label}`}
                    className={`${styles.statusDotBtn} ${active ? styles.statusDotBtnActive : ""}`}
                    onClick={() => updateProfileCard({ status: st })}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        border: st === "invisible" ? `1.5px solid ${meta.color}` : "none",
                        background: st === "invisible" ? "transparent" : meta.color,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              height: 1,
              background: "var(--ps-line, var(--sr-line))",
              margin: "10px 0 6px",
            }}
          />

          <button
            type="button"
            className={styles.popoverMenuBtn}
            style={{ color: "var(--ps-ink, var(--sr-ink))" }}
            onClick={() => {
              onClose();
              openProfile(username);
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
              <User size={15} />
              View Full Profile
            </span>
            <ChevronRight size={14} style={{ color: "var(--ps-ink-muted, var(--sr-ink-faint))" }} />
          </button>

          <button
            type="button"
            className={styles.popoverMenuBtn}
            style={{ color: "var(--ps-ink, var(--sr-ink))" }}
            onClick={() => {
              onClose();
              openProfile(username, { mode: "customize" });
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
              <Sparkles size={15} />
              Customize Profile
            </span>
            <ChevronRight size={14} style={{ color: "var(--ps-ink-muted, var(--sr-ink-faint))" }} />
          </button>

          <button
            type="button"
            className={styles.popoverMenuBtn}
            style={{ color: "var(--ps-ink, var(--sr-ink))" }}
            onClick={() => {
              onClose();
              openSettings("account");
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
              <SlidersHorizontal size={15} />
              Social preferences
            </span>
          </button>

          <button
            type="button"
            className={styles.popoverMenuBtn}
            style={{ color: "var(--ps-ink, var(--sr-ink))" }}
            onClick={() => {
              onClose();
              setArrangeActive(true);
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
              <LayoutGrid size={15} />
              Arrange layout
            </span>
            <ChevronRight size={14} style={{ color: "var(--ps-ink-muted, var(--sr-ink-faint))" }} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── You Widget ─────────────────────────────────────────────────────────────

export function YouWidget({
  orientation,
  compact = false,
  inChannelBottom = false,
}: {
  orientation: SlotOrientation;
  compact?: boolean;
  inChannelBottom?: boolean;
}) {
  const {
    user,
    voicePrefs,
    updateVoicePrefs,
    profileCard,
    openSettings,
    arrangeActive,
  } = useSocialRooms();

  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverAnchorRect, setPopoverAnchorRect] = useState<DOMRect | null>(null);
  const avatarBtnRef = useRef<HTMLButtonElement>(null);

  const isVertical = orientation === "vertical" && !inChannelBottom;
  const effectiveStatus: PresenceStatus =
    user?.activeSessionStartedAt && profileCard.status === "online"
      ? "studying"
      : profileCard.status;
  const profileStyle = useMemo(
    () => extractProfileStyle(user?.characterConfig),
    [user?.characterConfig]
  );

  return (
    <>
      <div
        className={`${styles.youPill} ${isVertical ? styles.youPillVertical : ""} ${
          inChannelBottom ? styles.youPillChannel : ""
        }`}
      >
        <div
          style={{
            display: "flex",
            flexDirection: isVertical ? "column" : "row",
            alignItems: "center",
            gap: compact ? 2 : 4,
          }}
        >
          <button
            type="button"
            title={voicePrefs.muted ? "Unmute microphone" : "Mute microphone"}
            aria-label={voicePrefs.muted ? "Unmute microphone" : "Mute microphone"}
            aria-pressed={voicePrefs.muted}
            className={`${styles.youIconBtn} ${compact ? styles.youIconBtnCompact : ""} ${
              voicePrefs.muted ? styles.youIconBtnDanger : ""
            }`}
            onClick={() => {
              if (!arrangeActive) updateVoicePrefs((p) => ({ ...p, muted: !p.muted }));
            }}
          >
            {voicePrefs.muted ? <MicOff size={15} /> : <Mic size={15} />}
          </button>

          <button
            type="button"
            title={voicePrefs.deafened ? "Undeafen audio" : "Deafen audio"}
            aria-label={voicePrefs.deafened ? "Undeafen audio" : "Deafen audio"}
            aria-pressed={voicePrefs.deafened}
            className={`${styles.youIconBtn} ${compact ? styles.youIconBtnCompact : ""} ${
              voicePrefs.deafened ? styles.youIconBtnDanger : ""
            }`}
            onClick={() => {
              if (!arrangeActive) updateVoicePrefs((p) => ({ ...p, deafened: !p.deafened }));
            }}
          >
            {voicePrefs.deafened ? <HeadphoneOff size={15} /> : <Headphones size={15} />}
          </button>

          <button
            type="button"
            title="Social preferences"
            aria-label="Social preferences"
            className={`${styles.youIconBtn} ${compact ? styles.youIconBtnCompact : ""}`}
            onClick={() => {
              if (!arrangeActive) openSettings("account");
            }}
          >
            <SlidersHorizontal size={15} />
          </button>
        </div>

        <button
          ref={avatarBtnRef}
          type="button"
          data-you-avatar-trigger="true"
          title={user?.name || user?.username || "Your profile"}
          aria-label="Open your profile card"
          aria-expanded={popoverOpen}
          className={styles.youAvatarBtn}
          onClick={(e) => {
            if (arrangeActive) return;
            setPopoverAnchorRect(e.currentTarget.getBoundingClientRect());
            setPopoverOpen((prev) => !prev);
          }}
        >
          <DecoratedAvatar
            avatarUrl={user?.avatarUrl}
            name={user?.name}
            username={user?.username}
            size={compact ? 26 : 30}
            style={profileStyle}
            presence={effectiveStatus}
            compact
          />
        </button>
      </div>

      {popoverOpen && !arrangeActive && (
        <UserProfilePopover
          anchorRect={popoverAnchorRect}
          onClose={() => setPopoverOpen(false)}
        />
      )}
    </>
  );
}

// ─── Search Widget ──────────────────────────────────────────────────────────

export function SearchWidget({
  orientation,
  compact = false,
}: {
  orientation: SlotOrientation;
  compact?: boolean;
}) {
  const { setQuickSearchOpen, arrangeActive } = useSocialRooms();
  const isVertical = orientation === "vertical";

  return (
    <button
      type="button"
      title="Quick search (⌘K)"
      aria-label="Open quick search"
      className={styles.searchWidgetBtn}
      style={
        isVertical || compact
          ? { padding: "0 10px", height: 36 }
          : undefined
      }
      onClick={() => {
        if (!arrangeActive) setQuickSearchOpen(true);
      }}
    >
      <Search size={14} />
      {!isVertical && !compact && <span>Search</span>}
      {!isVertical && <kbd className={styles.kbdBadge}>⌘K</kbd>}
    </button>
  );
}

// ─── Now Box Widget ─────────────────────────────────────────────────────────

export function NowBoxWidget({
  orientation,
  compact = false,
}: {
  orientation: SlotOrientation;
  compact?: boolean;
}) {
  const {
    studyingFriendsCount,
    hasActiveParty,
    activePartyName,
    activePartyMemberCount,
    openFocusPartyView,
    openFriendsView,
    arrangeActive,
  } = useSocialRooms();

  const isVertical = orientation === "vertical";

  return (
    <button
      type="button"
      className={`${styles.nowBoxWidget} ${isVertical ? styles.nowBoxVertical : ""}`}
      title={
        hasActiveParty
          ? `Focus Room: ${activePartyName ?? "Your room"}`
          : `${studyingFriendsCount} friends studying now`
      }
      onClick={() => {
        if (arrangeActive) return;
        if (hasActiveParty) {
          openFocusPartyView();
        } else {
          openFriendsView();
        }
      }}
    >
      {hasActiveParty ? (
        <>
          <Flame size={14} style={{ color: "var(--sr-accent-ink)", flexShrink: 0 }} />
          {!compact && (
            <span style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 140 }}>
              {activePartyName || "Focus Room"}
            </span>
          )}
          <span className={styles.tabular} style={{ fontSize: 11.5, color: "var(--sr-ink-soft)" }}>
            {activePartyMemberCount} live
          </span>
        </>
      ) : (
        <>
          <span className={styles.nowBoxPulse} aria-hidden="true" />
          <span className={styles.tabular} style={{ fontWeight: 600 }}>
            {studyingFriendsCount}
          </span>
          {!compact && !isVertical && (
            <span style={{ color: "var(--sr-ink-soft)", whiteSpace: "nowrap" }}>
              studying now
            </span>
          )}
        </>
      )}
    </button>
  );
}

// ─── Classic Mode Left Rail (frame_035) ─────────────────────────────────────

export function ClassicLeftRail() {
  const {
    user,
    servers,
    activeView,
    openFriendsView,
    openServerChannelView,
    setActiveModal,
    voicePrefs,
    updateVoicePrefs,
    profileCard,
  } = useSocialRooms();

  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverAnchorRect, setPopoverAnchorRect] = useState<DOMRect | null>(null);
  const avatarBtnRef = useRef<HTMLButtonElement>(null);

  const isHomeActive = activeView.kind !== "server";
  const effectiveStatus: PresenceStatus =
    user?.activeSessionStartedAt && profileCard.status === "online"
      ? "studying"
      : profileCard.status;
  const profileStyle = useMemo(
    () => extractProfileStyle(user?.characterConfig),
    [user?.characterConfig]
  );

  return (
    <>
      <aside aria-label="Classic workspace rail" className={styles.classicRail}>
        <div className={styles.classicRailTop}>
          <button
            type="button"
            title="Messages & Your people"
            aria-label="Messages and Your people"
            aria-current={isHomeActive ? "page" : undefined}
            className={`${styles.dockBtn} ${isHomeActive ? styles.dockBtnActive : ""}`}
            onClick={openFriendsView}
          >
            <SylfMark size={20} />
            {isHomeActive && <span aria-hidden="true" className={styles.markerVertical} />}
          </button>

          <span aria-hidden="true" className={styles.dockSeparatorV} />

          {servers.map((srv) => {
            const isActive = activeView.kind === "server" && activeView.serverId === srv.id;
            const initial = srv.icon?.trim() || srv.name.trim().charAt(0).toUpperCase() || "S";
            return (
              <button
                key={srv.id}
                type="button"
                title={srv.name}
                aria-label={`Open ${srv.name}`}
                aria-current={isActive ? "page" : undefined}
                className={`${styles.dockBtn} ${isActive ? styles.dockBtnActive : ""}`}
                onClick={() => openServerChannelView(srv.id)}
              >
                <span style={{ fontSize: 14, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  {srv.isOfficial || srv.icon === "sylf" ? <SylfMark size={18} /> : initial}
                </span>
                {isActive && <span aria-hidden="true" className={styles.markerVertical} />}
              </button>
            );
          })}

          <button
            type="button"
            title="Create or join a server"
            aria-label="Create or join a server"
            className={styles.dockAddBtn}
            onClick={() => setActiveModal({ kind: "create-server", initialTab: "fresh" })}
          >
            <Plus size={16} />
          </button>
        </div>

        <div className={styles.classicRailBottom}>
          <button
            type="button"
            title={voicePrefs.muted ? "Unmute microphone" : "Mute microphone"}
            aria-label={voicePrefs.muted ? "Unmute microphone" : "Mute microphone"}
            aria-pressed={voicePrefs.muted}
            className={`${styles.youIconBtn} ${voicePrefs.muted ? styles.youIconBtnDanger : ""}`}
            onClick={() => updateVoicePrefs((p) => ({ ...p, muted: !p.muted }))}
          >
            {voicePrefs.muted ? <MicOff size={15} /> : <Mic size={15} />}
          </button>

          <button
            type="button"
            title={voicePrefs.deafened ? "Undeafen audio" : "Deafen audio"}
            aria-label={voicePrefs.deafened ? "Undeafen audio" : "Deafen audio"}
            aria-pressed={voicePrefs.deafened}
            className={`${styles.youIconBtn} ${voicePrefs.deafened ? styles.youIconBtnDanger : ""}`}
            onClick={() => updateVoicePrefs((p) => ({ ...p, deafened: !p.deafened }))}
          >
            {voicePrefs.deafened ? <HeadphoneOff size={15} /> : <Headphones size={15} />}
          </button>

          <button
            ref={avatarBtnRef}
            type="button"
            data-you-avatar-trigger="true"
            title={user?.name || user?.username || "Your profile"}
            aria-label="Open your profile card"
            aria-expanded={popoverOpen}
            className={styles.youAvatarBtn}
            onClick={(e) => {
              setPopoverAnchorRect(e.currentTarget.getBoundingClientRect());
              setPopoverOpen((prev) => !prev);
            }}
          >
            <DecoratedAvatar
              avatarUrl={user?.avatarUrl}
              name={user?.name}
              username={user?.username}
              size={32}
              style={profileStyle}
              presence={effectiveStatus}
              compact
            />
          </button>
        </div>
      </aside>

      {popoverOpen && (
        <UserProfilePopover
          anchorRect={popoverAnchorRect}
          onClose={() => setPopoverOpen(false)}
        />
      )}
    </>
  );
}

// ─── Helper to render any perimeter widget by ID ─────────────────────────────

export function renderPerimeterWidget(
  widgetId: "dock" | "you" | "search" | "nowBox",
  config: WidgetConfig
): ReactNode {
  const orientation = slotOrientation(config.slot);
  const compact = config.size === "compact";
  switch (widgetId) {
    case "dock":
      return <DockWidget orientation={orientation} compact={compact} />;
    case "you":
      return (
        <YouWidget
          orientation={orientation}
          compact={compact}
          inChannelBottom={config.slot === "channel-bottom"}
        />
      );
    case "search":
      return <SearchWidget orientation={orientation} compact={compact} />;
    case "nowBox":
      return <NowBoxWidget orientation={orientation} compact={compact} />;
  }
}
