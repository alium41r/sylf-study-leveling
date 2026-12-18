"use client";

import React, { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  MOTION_DURATION,
  MOTION_SPRING,
  backdropVariants,
  bottomSheetVariants,
  fadeVariants,
} from "@/lib/motion";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import {
  X,
  Users,
  UserPlus,
  Bell,
  BellOff,
  LogOut,
  ExternalLink,
  Check,
  Edit2,
  Trash2,
  Camera,
  Upload,
  Link2,
  Loader2,
  Pin,
} from "lucide-react";
import { ConversationDetail } from "./ChatHeader";
import { getSocialRootCssVars, useIsMounted } from "./rooms/ServerModal";

interface PinnedMessageEntry {
  id: string;
  authorName: string;
  content: string;
  createdAt: string | number;
}

const PINS_STORAGE_PREFIX = "sylf_social_pins_v1:";
const PINS_UPDATED_EVENT = "sylf-social-pins-updated";
const EMPTY_DM_PINS: PinnedMessageEntry[] = [];
let cachedDmPinKey = "";
let cachedDmPinRaw: string | null = null;
let cachedDmPinList: PinnedMessageEntry[] = EMPTY_DM_PINS;

function getDmPinsSnapshot(scopeKey: string): PinnedMessageEntry[] {
  if (typeof window === "undefined") return EMPTY_DM_PINS;
  const storageKey = `${PINS_STORAGE_PREFIX}${scopeKey}`;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (storageKey === cachedDmPinKey && raw === cachedDmPinRaw) {
      return cachedDmPinList;
    }
    cachedDmPinKey = storageKey;
    cachedDmPinRaw = raw;
    if (!raw) {
      cachedDmPinList = EMPTY_DM_PINS;
      return EMPTY_DM_PINS;
    }
    const parsed = JSON.parse(raw);
    cachedDmPinList = Array.isArray(parsed) ? parsed : EMPTY_DM_PINS;
    return cachedDmPinList;
  } catch {
    return EMPTY_DM_PINS;
  }
}

function unpinDmMessage(scopeKey: string, id: string): void {
  const next = getDmPinsSnapshot(scopeKey).filter((item) => item.id !== id);
  if (typeof window !== "undefined") {
    try {
      if (next.length === 0) {
        window.localStorage.removeItem(`${PINS_STORAGE_PREFIX}${scopeKey}`);
      } else {
        window.localStorage.setItem(`${PINS_STORAGE_PREFIX}${scopeKey}`, JSON.stringify(next));
      }
      window.dispatchEvent(new CustomEvent(PINS_UPDATED_EVENT, { detail: { scopeKey } }));
    } catch {
      // Ignore storage errors
    }
  }
}

interface ChatDetailsDrawerProps {
  conversation: ConversationDetail;
  currentUserId: number;
  isOpen: boolean;
  onClose: () => void;
  onAddMember: (userId: number) => Promise<void>;
  onRemoveMember: (userId: number) => Promise<void>;
  onLeaveGroup: () => Promise<void>;
  onUpdateGroupName: (name: string) => Promise<void>;
  onUpdateGroupAvatar?: (avatarUrl: string | null) => Promise<void>;
}

function subscribeMobileMedia(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia("(max-width: 767px)");
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function getMobileMediaSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(max-width: 767px)").matches;
}

const rightDrawerVariants = {
  initial: { x: "100%", opacity: 0.7 },
  animate: { x: 0, opacity: 1, transition: MOTION_SPRING.drawer },
  exit: {
    x: "100%",
    opacity: 0.7,
    pointerEvents: "none" as const,
    transition: { duration: MOTION_DURATION.fast, ease: "easeIn" as const },
  },
};

export function ChatDetailsDrawer({
  conversation,
  currentUserId,
  isOpen,
  onClose,
  onAddMember,
  onRemoveMember,
  onLeaveGroup,
  onUpdateGroupName,
  onUpdateGroupAvatar,
}: ChatDetailsDrawerProps) {
  const isMounted = useIsMounted();
  const reducedMotion = useReducedMotion() ?? false;
  const isMobile = useSyncExternalStore(
    subscribeMobileMedia,
    getMobileMediaSnapshot,
    () => false
  );
  const { openProfile } = useProfileModal();
  const [isMuted, setIsMuted] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [groupNameInput, setGroupNameInput] = useState(conversation.name || "");
  const [isEditingAvatar, setIsEditingAvatar] = useState(false);
  const [avatarMode, setAvatarMode] = useState<"UPLOAD" | "URL">("UPLOAD");
  const [previewAvatarUrl, setPreviewAvatarUrl] = useState<string>(conversation.avatarUrl || "");
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<{ id: number; username: string; name: string | null; hunterRank: string }[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isAddingId, setIsAddingId] = useState<number | null>(null);

  const pinScopeKey = `dm:${conversation.id}`;

  const subscribeDmPins = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === "undefined") return () => {};

      const handlePinsUpdated = (e: Event) => {
        const detail = (e as CustomEvent<{ scopeKey?: string }>).detail;
        if (!detail?.scopeKey || detail.scopeKey === pinScopeKey) {
          onStoreChange();
        }
      };

      const handleStorage = (e: StorageEvent) => {
        if (e.key === `${PINS_STORAGE_PREFIX}${pinScopeKey}`) {
          onStoreChange();
        }
      };

      window.addEventListener(PINS_UPDATED_EVENT, handlePinsUpdated);
      window.addEventListener("storage", handleStorage);
      return () => {
        window.removeEventListener(PINS_UPDATED_EVENT, handlePinsUpdated);
        window.removeEventListener("storage", handleStorage);
      };
    },
    [pinScopeKey]
  );

  const pinnedMessages = useSyncExternalStore(
    subscribeDmPins,
    () => getDmPinsSnapshot(pinScopeKey),
    () => EMPTY_DM_PINS
  );

  const handleUnpinMessage = (id: string) => {
    unpinDmMessage(pinScopeKey, id);
  };

  const isGroupAdmin = conversation.isGroup && conversation.createdBy === currentUserId;
  const otherParticipant = !conversation.isGroup
    ? conversation.participants.find((p) => p.id !== currentUserId)
    : null;

  const convSyncKey = `${conversation.id}:${conversation.name ?? ""}:${conversation.avatarUrl ?? ""}`;
  const [seenConvSyncKey, setSeenConvSyncKey] = useState(convSyncKey);
  if (seenConvSyncKey !== convSyncKey) {
    setSeenConvSyncKey(convSyncKey);
    setGroupNameInput(conversation.name || "");
    setPreviewAvatarUrl(conversation.avatarUrl || "");
  }

  // Client-side Image Compression & Resizing (Max 400px for group avatar)
  const processImageFile = (file: File, callback: (dataUrl: string) => void, maxDim: number = 400) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const rawUrl = e.target?.result as string;
      if (!rawUrl) return;

      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/webp", 0.85);
          callback(compressed);
        } else {
          callback(rawUrl);
        }
      };
      img.onerror = () => callback(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAvatar = async () => {
    if (!onUpdateGroupAvatar) return;
    setIsSavingAvatar(true);
    try {
      await onUpdateGroupAvatar(previewAvatarUrl.trim() || null);
      setIsEditingAvatar(false);
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!onUpdateGroupAvatar) return;
    setIsSavingAvatar(true);
    try {
      await onUpdateGroupAvatar(null);
      setPreviewAvatarUrl("");
      setIsEditingAvatar(false);
    } finally {
      setIsSavingAvatar(false);
    }
  };

  // Search scholars for group invite
  useEffect(() => {
    if (!searchQuery || searchQuery.length < 2 || !conversation.isGroup) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`/api/users/search?q=${encodeURIComponent(searchQuery)}`);
        if (!cancelled && res.ok) {
          const data = (await res.json()) as {
            id: number;
            username: string;
            name: string | null;
            hunterRank: string;
          }[];
          const currentMemberIds = conversation.participants.map((p) => p.id);
          setSearchResults(data.filter((u) => !currentMemberIds.includes(u.id)));
        }
      } catch (err) {
        console.error("Search user error:", err);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, conversation.participants, conversation.isGroup]);

  const visibleSearchResults = searchQuery.length >= 2 && conversation.isGroup ? searchResults : [];

  const handleSaveGroupName = async () => {
    if (!groupNameInput.trim() || groupNameInput.trim() === conversation.name) {
      setIsEditingName(false);
      return;
    }
    await onUpdateGroupName(groupNameInput.trim());
    setIsEditingName(false);
  };

  const handleAddMemberClick = async (userId: number) => {
    setIsAddingId(userId);
    try {
      await onAddMember(userId);
      setSearchQuery("");
      setSearchResults([]);
    } finally {
      setIsAddingId(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const drawerVariants = reducedMotion
    ? fadeVariants
    : isMobile
      ? bottomSheetVariants
      : rightDrawerVariants;

  if (!isMounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="chat-details-drawer-root"
          style={getSocialRootCssVars()}
          initial="initial"
          animate="animate"
          exit="exit"
          className="fixed inset-0 z-[100] overflow-hidden flex items-end md:items-stretch justify-end"
        >
          {/* Backdrop Blur */}
          <motion.div
            variants={backdropVariants}
            onClick={onClose}
            className="absolute inset-0 bg-[var(--aloft-scrim,var(--overlay-bg,color-mix(in_srgb,#000_55%,transparent)))] backdrop-blur-sm"
            aria-hidden="true"
          />

          {/* Slide-over Drawer Panel (Bottom sheet on <768px, right drawer on >=768px) */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={conversation.isGroup ? "Group Details & Roster" : "Direct Message Dossier"}
            variants={drawerVariants}
            className="relative w-full md:max-w-md h-[90dvh] max-h-[90dvh] md:h-full md:max-h-none rounded-t-2xl md:rounded-none bg-[var(--aloft-float,var(--surface-raised,var(--bg-panel)))] border-t md:border-t-0 md:border-l border-[var(--aloft-line-strong,var(--border-subtle))] shadow-2xl backdrop-blur-2xl flex flex-col z-10 overflow-hidden"
          >
            {/* Drawer Header */}
            <div className="px-4 py-3 md:p-5 border-b border-[var(--aloft-line,var(--border-subtle))] flex items-center justify-between shrink-0 bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))]">
              <span className="text-xs font-bold font-['Rajdhani'] uppercase tracking-widest text-[color:var(--aloft-accent-ink,var(--accent-text-light))]">
                {conversation.isGroup ? "Group Details & Roster" : "Direct Message Dossier"}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-1.5 rounded-xl flex items-center justify-center text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-colors"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar p-4 md:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] flex flex-col gap-5 md:gap-6">
              {/* ─── Case 1: Direct Message Dossier ────────────────── */}
              {!conversation.isGroup && otherParticipant && (
                <div className="flex flex-col gap-6">
                  {/* Avatar & Profile Card Preview */}
                  <div className="p-5 rounded-2xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] flex flex-col items-center text-center gap-3 relative overflow-hidden shadow-inner">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        openProfile(otherParticipant.username);
                      }}
                      className="flex flex-col items-center gap-2 bg-transparent border-0 p-0 cursor-pointer group/profile"
                    >
                      <div className="relative">
                        <div
                          className="w-20 h-20 text-2xl rounded-2xl overflow-hidden shadow-xl flex items-center justify-center bg-[var(--aloft-raised,var(--surface-2,var(--bg-panel)))] border border-[var(--aloft-line,var(--border-subtle))] shrink-0"
                        >
                          {otherParticipant.avatarUrl ? (
                            <img
                              src={otherParticipant.avatarUrl}
                              alt={otherParticipant.username}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="font-bold font-['Rajdhani'] text-[color:var(--aloft-accent-ink,var(--accent-text-light))]">
                              {(otherParticipant.name || otherParticipant.username || "S").charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <span
                          className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] ${
                            otherParticipant.isOnline ? "bg-emerald-500" : "bg-zinc-500"
                          }`}
                        />
                      </div>

                      <div>
                        <h3 className="text-xl font-bold font-['Rajdhani'] text-[var(--aloft-ink,var(--text-primary))] group-hover/profile:text-[color:var(--aloft-accent-ink,var(--accent-text-light))] transition-colors">
                          {otherParticipant.name || otherParticipant.username}
                        </h3>
                        <p className="text-xs text-[var(--aloft-ink-faint,var(--text-muted))] font-mono">@{otherParticipant.username}</p>
                      </div>
                    </button>

                    {/* Rank & Level Badges */}
                    <div className="flex items-center gap-2 mt-1">
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] border border-accent-primary-mid text-[color:var(--aloft-accent-ink,var(--accent-text-light))] text-xs font-['Rajdhani'] font-bold uppercase tracking-wider">
                        Rank {otherParticipant.hunterRank}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--aloft-raised,var(--surface-2,var(--bg-panel)))] border border-[var(--aloft-line,var(--border-subtle))] text-[var(--aloft-ink-soft,var(--text-secondary))] text-xs font-['Rajdhani'] font-bold">
                        Level {otherParticipant.level}
                      </span>
                    </div>

                    {otherParticipant.bio && (
                      <p className="text-xs text-[var(--aloft-ink-soft,var(--text-secondary))] font-['Rajdhani'] italic mt-1 max-w-xs">
                        &ldquo;{otherParticipant.bio}&rdquo;
                      </p>
                    )}

                    {/* View Full Public Profile Modal Button */}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        openProfile(otherParticipant.username);
                      }}
                      className="btn-primary w-full mt-3 py-2.5 text-xs flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>VIEW PUBLIC PROFILE</span>
                    </button>
                  </div>

                  {/* Settings & Options */}
                  <div className="p-4 rounded-2xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5 text-[var(--aloft-ink,var(--text-primary))] text-xs font-bold font-['Rajdhani']">
                        {isMuted ? <BellOff className="w-4 h-4 text-[var(--aloft-critical,var(--status-red))]" /> : <Bell className="w-4 h-4 text-[color:var(--aloft-accent-ink,var(--accent-text-light))]" />}
                        <span>Mute Notifications</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsMuted((prev) => !prev)}
                        className={`w-10 h-6 rounded-full transition-colors relative p-0.5 ${
                          isMuted ? "bg-[var(--aloft-accent,var(--accent-primary))]" : "bg-[var(--aloft-sunken,var(--surface-2))] border border-[var(--aloft-line,var(--border-subtle))]"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                            isMuted ? "translate-x-4" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ─── Case 2: Group Chat Dossier & Member Roster ────── */}
              {conversation.isGroup && (
                <div className="flex flex-col gap-6">
                  {/* Group Info Card */}
                  <div className="p-5 rounded-2xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] flex flex-col gap-4 shadow-inner">
                    <div className="flex items-center gap-3.5">
                      {/* Group Avatar Thumbnail with Edit Overlay */}
                      <div className="relative group/avatar shrink-0">
                        <div className="w-14 h-14 rounded-2xl bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] border border-accent-primary-mid/60 flex items-center justify-center text-[color:var(--aloft-accent-ink,var(--accent-text-light))] font-bold overflow-hidden shadow-md">
                          {conversation.avatarUrl ? (
                            <img
                              src={conversation.avatarUrl}
                              alt={conversation.name || "Group"}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Users className="w-6 h-6 text-[color:var(--aloft-accent-ink,var(--accent-text-light))]" />
                          )}
                        </div>

                        {/* Camera Overlay Button */}
                        {isGroupAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingAvatar((prev) => !prev);
                              setPreviewAvatarUrl(conversation.avatarUrl || "");
                            }}
                            className="absolute inset-0 rounded-2xl bg-black/60 opacity-0 pointer-events-none group-hover/avatar:opacity-100 group-hover/avatar:pointer-events-auto group-focus-within/avatar:opacity-100 group-focus-within/avatar:pointer-events-auto flex items-center justify-center transition-opacity text-white"
                            title="Change group image"
                          >
                            <Camera className="w-5 h-5 drop-shadow" />
                          </button>
                        )}

                        {/* Bottom-right Camera Badge (Mobile/Quick Click) */}
                        {isGroupAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingAvatar((prev) => !prev);
                              setPreviewAvatarUrl(conversation.avatarUrl || "");
                            }}
                            className="absolute -bottom-1 -right-1 p-1 rounded-full bg-[var(--aloft-accent,var(--accent-primary))] text-[var(--aloft-accent-on,var(--accent-foreground))] border-2 border-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] shadow transition-colors"
                            title="Change group image"
                          >
                            <Camera className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        {isEditingName ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={groupNameInput}
                              onChange={(e) => setGroupNameInput(e.target.value)}
                              className="input-field py-1 text-sm bg-[var(--aloft-sunken,var(--input-bg,var(--surface-2)))]"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={handleSaveGroupName}
                              className="p-1 text-[var(--aloft-positive,var(--status-green))] hover:opacity-80"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-bold font-['Rajdhani'] text-[var(--aloft-ink,var(--text-primary))] truncate">
                              {conversation.name || "Study Group"}
                            </h3>
                            {isGroupAdmin && (
                              <button
                                type="button"
                                onClick={() => setIsEditingName(true)}
                                className="p-1 text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] text-xs"
                                title="Edit group name"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                        <p className="text-xs text-[var(--aloft-ink-faint,var(--text-muted))] font-['Rajdhani']">
                          {conversation.participants.length} total members
                        </p>

                        {isGroupAdmin && !isEditingAvatar && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingAvatar(true);
                              setPreviewAvatarUrl(conversation.avatarUrl || "");
                            }}
                            className="mt-1.5 text-[11px] font-['Rajdhani'] font-bold text-[color:var(--aloft-accent-ink,var(--accent-text-light))] hover:underline flex items-center gap-1"
                          >
                            <Camera className="w-3 h-3 text-[var(--aloft-accent,var(--accent-primary))]" />
                            <span>{conversation.avatarUrl ? "Change Group Image" : "Add Group Image"}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Expandable Group Avatar Editor */}
                    <AnimatePresence>
                      {isEditingAvatar && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="pt-3 border-t border-[var(--aloft-line,var(--border-subtle))] flex flex-col gap-3 overflow-hidden"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold font-['Rajdhani'] uppercase tracking-wider text-[var(--aloft-ink-faint,var(--text-muted))]">
                              Group Image
                            </span>
                            {/* Mode Switcher Tabs */}
                            <div className="flex items-center bg-[var(--aloft-sunken,var(--surface-2))] p-0.5 rounded-lg border border-[var(--aloft-line,var(--border-subtle))]">
                              <button
                                type="button"
                                onClick={() => setAvatarMode("UPLOAD")}
                                className={`px-2.5 py-1 rounded-md text-[10px] font-bold font-['Rajdhani'] uppercase transition-all flex items-center gap-1 ${
                                  avatarMode === "UPLOAD"
                                    ? "bg-[var(--aloft-accent,var(--accent-primary))] text-[var(--aloft-accent-on,var(--accent-foreground))] shadow-sm"
                                    : "text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))]"
                                }`}
                              >
                                <Upload className="w-3 h-3" />
                                <span>Upload</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setAvatarMode("URL")}
                                className={`px-2.5 py-1 rounded-md text-[10px] font-bold font-['Rajdhani'] uppercase transition-all flex items-center gap-1 ${
                                  avatarMode === "URL"
                                    ? "bg-[var(--aloft-accent,var(--accent-primary))] text-[var(--aloft-accent-on,var(--accent-foreground))] shadow-sm"
                                    : "text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))]"
                                }`}
                              >
                                <Link2 className="w-3 h-3" />
                                <span>URL</span>
                              </button>
                            </div>
                          </div>

                          {/* Hidden File Input */}
                          <input
                            ref={avatarFileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                processImageFile(file, (compressedUrl) => setPreviewAvatarUrl(compressedUrl), 400);
                              }
                              e.target.value = "";
                            }}
                          />

                          {/* Mode: File Upload */}
                          {avatarMode === "UPLOAD" ? (
                            <div className="flex items-center gap-3">
                              <div className="w-12 h-12 rounded-xl bg-[var(--aloft-sunken,var(--surface-2))] border border-[var(--aloft-line,var(--border-subtle))] flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                                {previewAvatarUrl ? (
                                  <img src={previewAvatarUrl} alt="Group Preview" className="w-full h-full object-cover" />
                                ) : (
                                  <Users className="w-5 h-5 text-[var(--aloft-ink-faint,var(--text-muted))]" />
                                )}
                              </div>

                              <div className="flex-1 flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => avatarFileInputRef.current?.click()}
                                  className="flex-1 py-2 px-3 rounded-xl bg-[var(--aloft-raised,var(--surface-2))] hover:bg-[var(--aloft-hover,var(--sub-surface))] border border-[var(--aloft-line,var(--border-subtle))] hover:border-accent-primary/60 text-xs font-['Rajdhani'] font-bold text-[var(--aloft-ink,var(--text-primary))] flex items-center justify-center gap-1.5 transition-all shadow-sm"
                                >
                                  <Upload className="w-3.5 h-3.5 text-[var(--aloft-accent,var(--accent-primary))]" />
                                  <span>{previewAvatarUrl ? "Replace Group Image" : "Upload from Computer"}</span>
                                </button>
                                {previewAvatarUrl && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewAvatarUrl("")}
                                    className="min-h-11 min-w-11 md:min-h-0 md:min-w-0 p-2 flex items-center justify-center rounded-xl bg-[var(--aloft-raised,var(--surface-2))] hover:bg-[var(--aloft-critical-wash,var(--aloft-hover))] border border-[var(--aloft-line,var(--border-subtle))] hover:border-[var(--aloft-critical,var(--status-red))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-critical,var(--status-red))] transition-all"
                                    title="Clear chosen file"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                            /* Mode: URL */
                            <div className="flex items-center gap-2">
                              <input
                                type="url"
                                value={previewAvatarUrl}
                                onChange={(e) => setPreviewAvatarUrl(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && previewAvatarUrl !== (conversation.avatarUrl || "")) {
                                    handleSaveAvatar();
                                  }
                                }}
                                placeholder="https://example.com/avatar.jpg"
                                className="flex-1 rounded-xl px-3 py-2 bg-[var(--aloft-sunken,var(--input-bg,var(--surface-2)))] border border-[var(--aloft-line,var(--border-subtle))] text-xs font-['Rajdhani'] text-[var(--aloft-ink,var(--text-primary))] placeholder:text-[var(--aloft-ink-faint,var(--text-muted))] focus:outline-none focus:border-accent-primary transition-all shadow-inner"
                              />
                              {previewAvatarUrl && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewAvatarUrl("")}
                                  className="min-h-11 min-w-11 md:min-h-0 md:min-w-0 p-2 flex items-center justify-center rounded-xl bg-[var(--aloft-raised,var(--surface-2))] hover:bg-[var(--aloft-critical-wash,var(--aloft-hover))] border border-[var(--aloft-line,var(--border-subtle))] hover:border-[var(--aloft-critical,var(--status-red))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-critical,var(--status-red))] transition-all"
                                  title="Clear URL"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}

                          {/* Action Buttons: Save / Remove / Cancel */}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            {conversation.avatarUrl ? (
                              <button
                                type="button"
                                disabled={isSavingAvatar}
                                onClick={handleRemoveAvatar}
                                className="px-3 py-1.5 rounded-lg bg-[var(--aloft-critical-wash,var(--aloft-hover))] hover:bg-[var(--aloft-critical-wash,var(--aloft-hover))] border border-[var(--aloft-critical,var(--status-red))] text-[var(--aloft-critical,var(--status-red))] text-xs font-['Rajdhani'] font-bold uppercase tracking-wider transition-all flex items-center gap-1 disabled:opacity-50"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove Image</span>
                              </button>
                            ) : <div />}

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isSavingAvatar}
                                onClick={() => {
                                  setIsEditingAvatar(false);
                                  setPreviewAvatarUrl(conversation.avatarUrl || "");
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[var(--aloft-raised,var(--surface-2))] hover:bg-[var(--aloft-hover,var(--sub-surface))] text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] text-xs font-['Rajdhani'] font-bold uppercase transition-all"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isSavingAvatar || previewAvatarUrl === (conversation.avatarUrl || "")}
                                onClick={handleSaveAvatar}
                                className="btn-primary px-3.5 py-1.5 text-xs font-['Rajdhani'] font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-50"
                              >
                                {isSavingAvatar ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                <span>Save Image</span>
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Member Roster */}
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold font-['Rajdhani'] uppercase tracking-wider text-[var(--aloft-ink-faint,var(--text-muted))]">
                        Member Roster ({conversation.participants.length})
                      </span>
                    </div>

                    <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                      {conversation.participants.map((p) => {
                        const isUserAdmin = conversation.createdBy === p.id;
                        const isMe = p.id === currentUserId;

                        return (
                          <div
                            key={p.id}
                            className="p-2 md:p-2.5 rounded-xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] hover:border-[var(--aloft-line-strong,var(--border-strong))] transition-all flex items-center justify-between gap-2 group"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                openProfile(p.username);
                              }}
                              className="flex items-center gap-3 cursor-pointer flex-1 min-w-0 min-h-[44px] md:min-h-0 bg-transparent border-0 p-0 text-left"
                            >
                              <div className="relative shrink-0">
                                <div className="w-8 h-8 rounded-lg overflow-hidden border border-[var(--aloft-line,var(--border-subtle))] bg-[var(--aloft-raised,var(--surface-2))] flex items-center justify-center">
                                  {p.avatarUrl ? (
                                    <img src={p.avatarUrl} alt={p.username} className="w-full h-full object-cover" />
                                  ) : (
                                    <span className="text-xs font-bold font-['Rajdhani'] text-[color:var(--aloft-accent-ink,var(--accent-text-light))]">
                                      {(p.name || p.username || "S").charAt(0).toUpperCase()}
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] ${
                                    p.isOnline ? "bg-emerald-500" : "bg-zinc-500"
                                  }`}
                                />
                              </div>

                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold font-['Rajdhani'] text-[var(--aloft-ink,var(--text-primary))] truncate hover:text-[color:var(--aloft-accent-ink,var(--accent-text-light))]">
                                    {p.name || p.username} {isMe && "(You)"}
                                  </span>
                                  {isUserAdmin && (
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-bold font-['Rajdhani'] bg-[var(--aloft-accent-wash,var(--accent-primary-dim))] text-[color:var(--aloft-accent-ink,var(--accent-text-light))] border border-accent-primary-mid">
                                      Admin
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-[var(--aloft-ink-faint,var(--text-muted))] font-mono">@{p.username}</span>
                              </div>
                            </button>

                            {/* Remove action for group admin */}
                            {!isMe && isGroupAdmin && (
                              <button
                                type="button"
                                onClick={() => onRemoveMember(p.id)}
                                className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-1.5 rounded flex items-center justify-center text-[var(--aloft-critical,var(--status-red))] opacity-100 md:opacity-0 md:group-hover:opacity-100 hover:bg-[var(--aloft-critical-wash,var(--aloft-hover))] transition-all text-xs shrink-0"
                                title="Remove member from group"
                                aria-label={`Remove ${p.name || p.username}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Add Member Search Deck */}
                  {isGroupAdmin && (
                  <div className="p-4 rounded-2xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] flex flex-col gap-2">
                    <span className="text-xs font-bold font-['Rajdhani'] uppercase tracking-wider text-[color:var(--aloft-accent-ink,var(--accent-text-light))] flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Invite Scholars</span>
                    </span>

                    <input
                      type="text"
                      placeholder="Search username or name..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="input-field py-1.5 text-xs bg-[var(--aloft-sunken,var(--input-bg,var(--surface-2)))]"
                    />

                    {/* Search Results */}
                    {isSearching ? (
                      <p className="text-xs text-[var(--aloft-ink-faint,var(--text-muted))] font-['Rajdhani']">Searching scholars...</p>
                    ) : visibleSearchResults.length > 0 ? (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar mt-1">
                        {visibleSearchResults.map((res) => (
                          <div
                            key={res.id}
                            className="min-h-11 min-w-11 md:min-h-0 md:min-w-0 p-2 flex items-center justify-center rounded-xl bg-[var(--aloft-raised,var(--surface-2))] border border-[var(--aloft-line,var(--border-subtle))] flex items-center justify-between text-xs"
                          >
                            <span className="font-['Rajdhani'] font-semibold text-[var(--aloft-ink,var(--text-primary))] truncate pr-2">
                              {res.name || res.username} (@{res.username})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAddMemberClick(res.id)}
                              disabled={isAddingId === res.id}
                              className="px-2.5 py-1 rounded-lg bg-[var(--aloft-accent,var(--accent-primary))] text-[var(--aloft-accent-on,var(--accent-foreground))] font-['Rajdhani'] font-bold text-xs uppercase tracking-wider hover:opacity-90 transition-opacity shrink-0"
                            >
                              {isAddingId === res.id ? "Adding..." : "+ Add"}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : searchQuery.length >= 2 ? (
                      <p className="text-xs text-[var(--aloft-ink-faint,var(--text-muted))] font-['Rajdhani']">No matching scholars found.</p>
                    ) : null}
                  </div>
                  )}

                  {/* Leave Group Action */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onLeaveGroup}
                      className="w-full py-3 min-h-11 rounded-xl bg-[var(--aloft-critical-wash,var(--aloft-hover))] hover:bg-[var(--aloft-critical-wash,var(--aloft-hover))] border border-[var(--aloft-critical,var(--status-red))] text-[var(--aloft-critical,var(--status-red))] font-['Rajdhani'] font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>LEAVE GROUP</span>
                    </button>
                  </div>
                </div>
              )}
              {/* ─── Pinned Messages Section ───────────────────────── */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold font-['Rajdhani'] uppercase tracking-wider text-[var(--aloft-ink-faint,var(--text-muted))] flex items-center gap-1.5">
                    <Pin className="w-3.5 h-3.5" />
                    <span className="tabular-nums">Pinned Messages ({pinnedMessages.length})</span>
                  </span>
                </div>

                {pinnedMessages.length === 0 ? (
                  <div className="p-3.5 rounded-2xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))]">
                    <p className="text-xs text-[var(--aloft-ink-faint,var(--text-muted))]">
                      No pinned messages yet.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                    {pinnedMessages.map((pin) => (
                      <div
                        key={pin.id}
                        className="p-3 rounded-xl bg-[var(--aloft-plane,var(--surface-1,var(--bg-abyss)))] border border-[var(--aloft-line,var(--border-subtle))] flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="block text-xs font-bold font-['Rajdhani'] text-[var(--aloft-ink,var(--text-primary))] truncate">
                            {pin.authorName}
                          </span>
                          <p className="text-xs text-[var(--aloft-ink-soft,var(--text-secondary))] line-clamp-2 break-words mt-0.5">
                            {pin.content}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUnpinMessage(pin.id)}
                          className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-1.5 rounded-lg flex items-center justify-center text-[var(--aloft-ink-faint,var(--text-muted))] hover:text-[var(--aloft-ink,var(--text-primary))] hover:bg-[var(--aloft-hover,var(--sub-surface))] transition-colors shrink-0"
                          aria-label={`Unpin message from ${pin.authorName}`}
                          title="Unpin message"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
