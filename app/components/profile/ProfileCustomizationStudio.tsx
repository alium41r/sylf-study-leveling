"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Coffee,
  Code2,
  Compass,
  Flame,
  Heart,
  Headphones,
  Image as ImageIcon,
  Layers,
  Loader2,
  Moon,
  Palette,
  RotateCcw,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Upload,
  User as UserIcon,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import { invalidateClientCache } from "@/lib/client-data-cache";
import { isClearOrSafeImageAddress } from "@/lib/image-address";
import {
  AVATAR_DECORATION_OPTIONS,
  BACKGROUND_EFFECT_OPTIONS,
  BANNER_ANIMATED_OPTIONS,
  BANNER_MODE_OPTIONS,
  BANNER_PATTERN_OPTIONS,
  BANNER_POSITION_OPTIONS,
  CUSTOM_TAG_ICONS,
  DEFAULT_PROFILE_STYLE,
  NAME_EFFECT_OPTIONS,
  NAME_FONT_OPTIONS,
  PROFILE_AVATAR_SHAPE_OPTIONS,
  PROFILE_BORDER_STYLE_OPTIONS,
  PROFILE_CARD_STYLE_OPTIONS,
  PROFILE_EFFECT_OPTIONS,
  PROFILE_STYLE_PRESETS,
  PROFILE_TWO_TONE_PAIRS,
  extractProfileStyle,
  mergeProfileStyleIntoCharacterConfig,
  randomizeProfileStyle,
  sanitizeProfileStyle,
  type CustomTagIconId,
  type ProfileStyleConfig,
} from "@/lib/profile-style";
import styles from "./ProfileCustomizationStudio.module.css";

export interface ProfileStudioDraft {
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string;
  socialLinks: Record<string, string>;
  style: ProfileStyleConfig;
}

export interface ProfileCustomizationStudioProps {
  user: {
    id: number;
    username: string;
    name?: string | null;
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    bio?: string | null;
    hunterRank?: string;
    level?: number;
    streakDays?: number;
    characterConfig?: Record<string, unknown> | null;
    socialLinks?: Record<string, string | null> | null;
    connectedAccounts?: Record<string, string | null> | null;
  };
  onClose: () => void;
  onSaved: (updated: {
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    bio?: string | null;
    socialLinks?: Record<string, string | null> | null;
    characterConfig: Record<string, unknown>;
  }) => void;
  renderPreview: (draft: ProfileStudioDraft) => React.ReactNode;
}

type StudioTabId =
  | "presets"
  | "identity"
  | "decorations"
  | "effects"
  | "banner"
  | "card";

const STUDIO_TABS: ReadonlyArray<{
  id: StudioTabId;
  label: string;
  Icon: React.ComponentType<{ size?: number }>;
}> = [
  { id: "presets", label: "Presets", Icon: Wand2 },
  { id: "identity", label: "Identity", Icon: UserIcon },
  { id: "decorations", label: "Decorations", Icon: Sparkles },
  { id: "effects", label: "Effects", Icon: Layers },
  { id: "banner", label: "Banner & BG", Icon: ImageIcon },
  { id: "card", label: "Colours & Card", Icon: Palette },
];

const STATUS_EMOJIS = ["", "📚", "🎧", "🔥", "⚡", "☕", "🌙", "🎯", "✨", "🧠", "💪"];

const SOCIAL_LINK_FIELDS: ReadonlyArray<{
  key: "github" | "discord" | "linkedin" | "twitter" | "website";
  label: string;
  placeholder: string;
  maxLen: number;
}> = [
  { key: "github", label: "GitHub", placeholder: "username or URL", maxLen: 100 },
  { key: "discord", label: "Discord", placeholder: "handle", maxLen: 100 },
  { key: "linkedin", label: "LinkedIn", placeholder: "profile URL or slug", maxLen: 100 },
  { key: "twitter", label: "X / Twitter", placeholder: "@handle", maxLen: 100 },
  { key: "website", label: "Website", placeholder: "https://example.com", maxLen: 200 },
];

const FEATURED_BADGE_CHOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: "rank", label: "Hunter Rank" },
  { id: "streak", label: "Study Streak" },
  { id: "scholar", label: "Scholar ID" },
  { id: "quests", label: "Quests Cleared" },
  { id: "focus", label: "Focus Hours" },
  { id: "early", label: "Early Adopter" },
];

const TAG_ICON_MAP: Record<CustomTagIconId, React.ComponentType<{ size?: number }>> = {
  sparkles: Sparkles,
  flame: Flame,
  book: BookOpen,
  headphones: Headphones,
  coffee: Coffee,
  code: Code2,
  star: Star,
  moon: Moon,
  compass: Compass,
  zap: Zap,
  heart: Heart,
  trophy: Trophy,
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.onload = (ev) => {
      if (typeof ev.target?.result === "string") resolve(ev.target.result);
      else reject(new Error("Could not read file."));
    };
    reader.readAsDataURL(file);
  });
}

async function processMediaUpload(
  file: File,
  opts: { maxDim: number; maxGifBytes: number | null }
): Promise<string> {
  if (!file || !file.type.startsWith("image/")) {
    throw new Error("Please select a PNG, JPEG, WebP, or GIF image.");
  }
  if (opts.maxGifBytes !== null && file.type === "image/gif") {
    if (file.size > opts.maxGifBytes) {
      const mb = Math.round(opts.maxGifBytes / (1024 * 1024));
      throw new Error(`GIF exceeds the ${mb} MB size limit.`);
    }
    return readFileAsDataUrl(file);
  }

  const rawUrl = await readFileAsDataUrl(file);
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(rawUrl);
    img.onload = () => {
      let { width, height } = img;
      if (width > opts.maxDim || height > opts.maxDim) {
        if (width > height) {
          height = Math.max(1, Math.round((height * opts.maxDim) / width));
          width = opts.maxDim;
        } else {
          width = Math.max(1, Math.round((width * opts.maxDim) / height));
          height = opts.maxDim;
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
        resolve(canvas.toDataURL("image/webp", 0.86));
      } catch {
        resolve(rawUrl);
      }
    };
    img.src = rawUrl;
  });
}

function buildInitialDraft(user: ProfileCustomizationStudioProps["user"]): ProfileStudioDraft {
  const rawLinks = user.socialLinks ?? {};
  const socialLinks: Record<string, string> = {};
  for (const { key } of SOCIAL_LINK_FIELDS) {
    const val = rawLinks[key];
    if (typeof val === "string" && val.trim()) {
      socialLinks[key] = val;
    }
  }
  return {
    avatarUrl: user.avatarUrl ?? null,
    bannerUrl: user.bannerUrl ?? null,
    bio: user.bio ?? "",
    socialLinks,
    style: extractProfileStyle(user.characterConfig),
  };
}

function cloneDraft(draft: ProfileStudioDraft): ProfileStudioDraft {
  return {
    avatarUrl: draft.avatarUrl,
    bannerUrl: draft.bannerUrl,
    bio: draft.bio,
    socialLinks: { ...draft.socialLinks },
    style: {
      ...draft.style,
      bannerGradient: { ...draft.style.bannerGradient },
      customTag: draft.style.customTag ? { ...draft.style.customTag } : null,
      featuredBadges: [...draft.style.featuredBadges],
    },
  };
}

function normalizeLinksPayload(links: Record<string, string>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const { key, maxLen } of SOCIAL_LINK_FIELDS) {
    const trimmed = (links[key] ?? "").trim().slice(0, maxLen);
    out[key] = trimmed.length > 0 ? trimmed : null;
  }
  return out;
}

export function ProfileCustomizationStudio({
  user,
  onClose,
  onSaved,
  renderPreview,
}: ProfileCustomizationStudioProps) {
  const { refreshStats } = useAuth();
  const [savedBaseline, setSavedBaseline] = useState<ProfileStudioDraft>(() =>
    buildInitialDraft(user)
  );
  const [draft, setDraft] = useState<ProfileStudioDraft>(() =>
    cloneDraft(buildInitialDraft(user))
  );
  const [activeTab, setActiveTab] = useState<StudioTabId>("presets");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const avatarFileRef = useRef<HTMLInputElement | null>(null);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);
  const bgFileRef = useRef<HTMLInputElement | null>(null);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(savedBaseline),
    [draft, savedBaseline]
  );

  const updateStyle = (
    updater:
      | Partial<ProfileStyleConfig>
      | ((prev: ProfileStyleConfig) => ProfileStyleConfig)
  ) => {
    setError(null);
    setDraft((prev) => {
      const nextStyle =
        typeof updater === "function"
          ? updater(prev.style)
          : { ...prev.style, ...updater };
      return { ...prev, style: nextStyle };
    });
  };

  const handleRandomize = () => {
    setError(null);
    setDraft((prev) => ({
      ...prev,
      style: randomizeProfileStyle(prev.style),
    }));
  };

  const handleResetToDefaultStyle = () => {
    setError(null);
    setDraft((prev) => ({
      ...prev,
      style: sanitizeProfileStyle(DEFAULT_PROFILE_STYLE),
    }));
  };

  const handleResetUnsaved = () => {
    setError(null);
    setDraft(cloneDraft(savedBaseline));
  };

  const handleAvatarUpload = async (file: File) => {
    setError(null);
    try {
      const dataUrl = await processMediaUpload(file, {
        maxDim: 512,
        maxGifBytes: 3 * 1024 * 1024,
      });
      setDraft((prev) => ({ ...prev, avatarUrl: dataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload avatar.");
    }
  };

  const handleBannerUpload = async (file: File) => {
    setError(null);
    try {
      const dataUrl = await processMediaUpload(file, {
        maxDim: 1280,
        maxGifBytes: 4 * 1024 * 1024,
      });
      setDraft((prev) => ({
        ...prev,
        bannerUrl: dataUrl,
        style: { ...prev.style, bannerMode: "image" },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload banner.");
    }
  };

  const handleBgImageUpload = async (file: File) => {
    setError(null);
    try {
      const dataUrl = await processMediaUpload(file, {
        maxDim: 1280,
        maxGifBytes: null,
      });
      updateStyle({ backgroundImageUrl: dataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload background.");
    }
  };

  const handleSave = async () => {
    if (saving || !isDirty) return;
    setError(null);

    if (
      !isClearOrSafeImageAddress(draft.avatarUrl) ||
      !isClearOrSafeImageAddress(draft.bannerUrl) ||
      !isClearOrSafeImageAddress(draft.style.backgroundImageUrl)
    ) {
      setError("Images must be a valid https address or uploaded image.");
      return;
    }

    const sanitizedStyle = sanitizeProfileStyle(draft.style);
    const nextCharacterConfig = mergeProfileStyleIntoCharacterConfig(
      user.characterConfig,
      sanitizedStyle
    );
    const normalizedLinks = normalizeLinksPayload(draft.socialLinks);
    const bioPayload = draft.bio.trim() ? draft.bio.trim().slice(0, 500) : null;

    setSaving(true);
    try {
      const res = await fetchWithTimeout(
        (input, init) =>
          apiFetch(
            typeof input === "string"
              ? input
              : input instanceof URL
                ? input.toString()
                : input.url,
            init
          ),
        "/api/profile/customization",
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            avatarUrl: draft.avatarUrl,
            bannerUrl: draft.bannerUrl,
            bio: bioPayload,
            socialLinks: normalizedLinks,
            characterConfig: nextCharacterConfig,
          }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        characterConfig?: Record<string, unknown>;
        user?: {
          avatarUrl?: string | null;
          bannerUrl?: string | null;
          bio?: string | null;
          socialLinks?: Record<string, string | null> | null;
          characterConfig?: Record<string, unknown>;
        };
      };

      if (!res.ok) {
        setError(data.error || "Could not save profile changes.");
        return;
      }

      const returnedConfig =
        data.characterConfig ?? data.user?.characterConfig ?? nextCharacterConfig;
      const updatedBaseline: ProfileStudioDraft = {
        avatarUrl: data.user?.avatarUrl !== undefined ? data.user.avatarUrl : draft.avatarUrl,
        bannerUrl: data.user?.bannerUrl !== undefined ? data.user.bannerUrl : draft.bannerUrl,
        bio: data.user?.bio ?? bioPayload ?? "",
        socialLinks: { ...draft.socialLinks },
        style: sanitizedStyle,
      };

      setSavedBaseline(cloneDraft(updatedBaseline));
      setDraft(cloneDraft(updatedBaseline));

      invalidateClientCache(`profile:${user.username.toLowerCase()}`);

      onSaved({
        avatarUrl: updatedBaseline.avatarUrl,
        bannerUrl: updatedBaseline.bannerUrl,
        bio: bioPayload,
        socialLinks: normalizedLinks,
        characterConfig: returnedConfig,
      });

      void refreshStats().catch(() => {
        // Non-blocking refresh
      });
    } catch {
      setError("Network error while saving profile changes.");
    } finally {
      setSaving(false);
    }
  };

  const displayInitial = (user.name || user.username || "S").charAt(0).toUpperCase();
  const currentTagIcon: CustomTagIconId = draft.style.customTag?.icon ?? "sparkles";
  const currentTagText = draft.style.customTag?.text ?? "";

  const toggleBadge = (badgeId: string) => {
    updateStyle((prev) => {
      const exists = prev.featuredBadges.includes(badgeId);
      if (exists) {
        return {
          ...prev,
          featuredBadges: prev.featuredBadges.filter((b) => b !== badgeId),
        };
      }
      if (prev.featuredBadges.length >= 6) return prev;
      return { ...prev, featuredBadges: [...prev.featuredBadges, badgeId] };
    });
  };

  return (
    <div className={styles.studioRoot}>
      {/* Top Bar */}
      <div className={styles.topBar}>
        <div className={styles.topTitleGroup}>
          <h2 className={styles.topTitle}>Profile Studio</h2>
          <span className={styles.topSub}>@{user.username}</span>
        </div>

        <div className={styles.topActions}>
          <button
            type="button"
            className={styles.btnGhost}
            onClick={handleRandomize}
          >
            <Shuffle size={14} />
            Randomize
          </button>
          <button
            type="button"
            className={styles.btnGhost}
            onClick={handleResetToDefaultStyle}
            title="Reset to Default Aloft style"
          >
            <RotateCcw size={14} />
            Reset
          </button>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Split-Screen Editor + Live Preview */}
      <div className={styles.splitBody}>
        <div className={styles.editorCol}>
          <div className={styles.tabBar} role="tablist" aria-label="Profile Studio sections">
            {STUDIO_TABS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={
                    active ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn
                  }
                  onClick={() => setActiveTab(id)}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.editorScroll} role="tabpanel">
            {/* TAB 1: PRESETS */}
            {activeTab === "presets" && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <h3 className={styles.sectionTitle}>Curated Presets</h3>
                  <span className={styles.sectionHint}>
                    {PROFILE_STYLE_PRESETS.length} themes · 1-click apply
                  </span>
                </div>
                <div className={styles.presetsGrid}>
                  {PROFILE_STYLE_PRESETS.map((preset) => {
                    const active = draft.style.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={
                          active
                            ? `${styles.optionCard} ${styles.optionCardActive}`
                            : styles.optionCard
                        }
                        onClick={() =>
                          updateStyle((prev) => ({
                            ...preset.style,
                            bannerGradient: { ...preset.style.bannerGradient },
                            pronouns: prev.pronouns,
                            customTag: prev.customTag,
                            statusEmoji: prev.statusEmoji,
                            statusText: prev.statusText,
                            featuredBadges: prev.featuredBadges,
                          }))
                        }
                      >
                        <div
                          className={styles.optionSwatchBar}
                          style={{
                            background: `linear-gradient(135deg, ${preset.swatch} 0%, ${preset.style.secondaryColor} 100%)`,
                          }}
                        >
                          <span
                            className={styles.optionAccentDot}
                            style={{ background: preset.accentPreview }}
                          />
                        </div>
                        <span className={styles.optionTitle}>{preset.label}</span>
                        <span className={styles.optionDesc}>{preset.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: IDENTITY */}
            {activeTab === "identity" && (
              <>
                <div className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h3 className={styles.sectionTitle}>Avatar &amp; Shape</h3>
                  </div>
                  <div className={styles.chipRow}>
                    <button
                      type="button"
                      className={styles.btnGhost}
                      onClick={() => avatarFileRef.current?.click()}
                    >
                      <Upload size={14} />
                      Upload avatar
                    </button>
                    {draft.avatarUrl && (
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, avatarUrl: null }))
                        }
                      >
                        <Trash2 size={14} />
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleAvatarUpload(file);
                      e.target.value = "";
                    }}
                  />
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="studio-avatar-url">
                      Avatar HTTPS URL
                    </label>
                    <input
                      id="studio-avatar-url"
                      type="url"
                      className={styles.input}
                      placeholder="https://example.com/avatar.png"
                      value={
                        draft.avatarUrl && !draft.avatarUrl.startsWith("data:")
                          ? draft.avatarUrl
                          : ""
                      }
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          avatarUrl: e.target.value.trim() || null,
                        }))
                      }
                    />
                  </div>
                  <div className={styles.chipRow} role="radiogroup" aria-label="Avatar shape">
                    {PROFILE_AVATAR_SHAPE_OPTIONS.map((opt) => {
                      const active = draft.style.avatarShape === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={
                            active
                              ? `${styles.chipBtn} ${styles.chipBtnActive}`
                              : styles.chipBtn
                          }
                          onClick={() => updateStyle({ avatarShape: opt.id })}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Display Name Styling</h3>
                  <div className={styles.field}>
                    <span className={styles.label}>Effect</span>
                    <div className={styles.chipRow}>
                      {NAME_EFFECT_OPTIONS.map((opt) => {
                        const active = draft.style.nameEffect === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className={
                              active
                                ? `${styles.chipBtn} ${styles.chipBtnActive}`
                                : styles.chipBtn
                            }
                            onClick={() =>
                              updateStyle({ nameEffect: opt.id, presetId: null })
                            }
                          >
                            <span
                              className={styles.chipDot}
                              style={{ background: opt.swatch }}
                            />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={styles.field}>
                    <span className={styles.label}>Font</span>
                    <div className={styles.chipRow}>
                      {NAME_FONT_OPTIONS.map((opt) => {
                        const active = draft.style.nameFont === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className={
                              active
                                ? `${styles.chipBtn} ${styles.chipBtnActive}`
                                : styles.chipBtn
                            }
                            onClick={() =>
                              updateStyle({ nameFont: opt.id, presetId: null })
                            }
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={styles.fieldGrid2}>
                    <div className={styles.field}>
                      <span className={styles.label}>Name primary colour</span>
                      <div className={styles.inputRow}>
                        <label className={styles.colorControl}>
                          <input
                            type="color"
                            aria-label="Name primary colour"
                            className={styles.colorSwatchInput}
                            value={draft.style.nameColor ?? "#a78bfa"}
                            onChange={(e) =>
                              updateStyle({ nameColor: e.target.value, presetId: null })
                            }
                          />
                          <span className={styles.monoHex}>
                            {draft.style.nameColor ?? "Auto"}
                          </span>
                        </label>
                        {draft.style.nameColor && (
                          <button
                            type="button"
                            className={styles.btnGhost}
                            onClick={() => updateStyle({ nameColor: null })}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    <div className={styles.field}>
                      <span className={styles.label}>Name gradient end</span>
                      <div className={styles.inputRow}>
                        <label className={styles.colorControl}>
                          <input
                            type="color"
                            aria-label="Name gradient end colour"
                            className={styles.colorSwatchInput}
                            value={draft.style.nameColorEnd ?? "#f472b6"}
                            onChange={(e) =>
                              updateStyle({
                                nameColorEnd: e.target.value,
                                presetId: null,
                              })
                            }
                          />
                          <span className={styles.monoHex}>
                            {draft.style.nameColorEnd ?? "Auto"}
                          </span>
                        </label>
                        {draft.style.nameColorEnd && (
                          <button
                            type="button"
                            className={styles.btnGhost}
                            onClick={() => updateStyle({ nameColorEnd: null })}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Pronouns, Guild Tag &amp; Status</h3>
                  <div className={styles.fieldGrid2}>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="studio-pronouns">
                        Pronouns
                      </label>
                      <input
                        id="studio-pronouns"
                        type="text"
                        className={styles.input}
                        placeholder="e.g. they/them"
                        maxLength={32}
                        value={draft.style.pronouns}
                        onChange={(e) => updateStyle({ pronouns: e.target.value })}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="studio-tag-text">
                        Guild / Clan tag (max 8)
                      </label>
                      <div className={styles.inputRow}>
                        <input
                          id="studio-tag-text"
                          type="text"
                          className={styles.input}
                          placeholder="SYLF"
                          maxLength={8}
                          value={currentTagText}
                          onChange={(e) => {
                            const text = e.target.value.slice(0, 8);
                            updateStyle({
                              customTag: text
                                ? { icon: currentTagIcon, text }
                                : null,
                            });
                          }}
                        />
                        {draft.style.customTag && (
                          <button
                            type="button"
                            className={styles.btnGhost}
                            onClick={() => updateStyle({ customTag: null })}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className={styles.field}>
                    <span className={styles.label}>Tag icon</span>
                    <div className={styles.chipRow}>
                      {CUSTOM_TAG_ICONS.map((iconId) => {
                        const IconComp = TAG_ICON_MAP[iconId];
                        const active = currentTagIcon === iconId;
                        return (
                          <button
                            key={iconId}
                            type="button"
                            aria-label={`Tag icon ${iconId}`}
                            className={
                              active
                                ? `${styles.chipBtn} ${styles.chipBtnActive}`
                                : styles.chipBtn
                            }
                            onClick={() =>
                              updateStyle({
                                customTag: {
                                  icon: iconId,
                                  text: currentTagText || "SYLF",
                                },
                              })
                            }
                          >
                            <IconComp size={13} />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={styles.field}>
                    <span className={styles.label}>Status thought bubble</span>
                    <div className={styles.emojiChipRow}>
                      {STATUS_EMOJIS.map((em) => {
                        const active = draft.style.statusEmoji === em;
                        return (
                          <button
                            key={em || "none"}
                            type="button"
                            className={
                              active
                                ? `${styles.emojiBtn} ${styles.emojiBtnActive}`
                                : styles.emojiBtn
                            }
                            onClick={() => updateStyle({ statusEmoji: em })}
                            aria-label={em ? `Emoji ${em}` : "No emoji"}
                          >
                            {em || "—"}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      aria-label="Status thought text"
                      className={styles.input}
                      placeholder="Deep in organic chem notes..."
                      maxLength={80}
                      value={draft.style.statusText}
                      onChange={(e) => updateStyle({ statusText: e.target.value })}
                    />
                  </div>

                  <div className={styles.field}>
                    <div className={styles.sectionHeader}>
                      <label className={styles.label} htmlFor="studio-bio">
                        Bio
                      </label>
                      <span className={styles.sectionHint}>
                        {draft.bio.length} / 500
                      </span>
                    </div>
                    <textarea
                      id="studio-bio"
                      className={styles.textarea}
                      maxLength={500}
                      placeholder="Tell fellow scholars what you are studying..."
                      value={draft.bio}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          bio: e.target.value.slice(0, 500),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Social Links</h3>
                  <div className={styles.fieldGrid2}>
                    {SOCIAL_LINK_FIELDS.map((item) => (
                      <div key={item.key} className={styles.field}>
                        <label
                          className={styles.label}
                          htmlFor={`studio-link-${item.key}`}
                        >
                          {item.label}
                        </label>
                        <input
                          id={`studio-link-${item.key}`}
                          type="text"
                          className={styles.input}
                          placeholder={item.placeholder}
                          maxLength={item.maxLen}
                          value={draft.socialLinks[item.key] ?? ""}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              socialLinks: {
                                ...prev.socialLinks,
                                [item.key]: e.target.value,
                              },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: DECORATIONS */}
            {activeTab === "decorations" && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <h3 className={styles.sectionTitle}>Avatar Decorations</h3>
                  <span className={styles.sectionHint}>
                    {AVATAR_DECORATION_OPTIONS.length} animated rings
                  </span>
                </div>
                <div className={styles.decorationsGrid}>
                  {AVATAR_DECORATION_OPTIONS.map((opt) => {
                    const active = draft.style.avatarDecoration === opt.id;
                    const ringBg =
                      opt.id === "none"
                        ? "rgba(255,255,255,0.12)"
                        : `linear-gradient(135deg, ${opt.swatch}, ${opt.accentPreview ?? opt.swatch})`;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={
                          active
                            ? `${styles.optionCard} ${styles.optionCardActive}`
                            : styles.optionCard
                        }
                        onClick={() =>
                          updateStyle({ avatarDecoration: opt.id, presetId: null })
                        }
                      >
                        <div className={styles.miniAvatarBox}>
                          <div
                            className={
                              opt.id !== "none"
                                ? `${styles.miniRing} ${styles.miniRingAnimated}`
                                : styles.miniRing
                            }
                            style={{ background: ringBg }}
                          >
                            <span className={styles.miniAvatarCore}>
                              {draft.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={draft.avatarUrl} alt="" />
                              ) : (
                                displayInitial
                              )}
                            </span>
                          </div>
                        </div>
                        <span className={styles.optionTitle}>{opt.label}</span>
                        <span className={styles.optionDesc}>{opt.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 4: EFFECTS */}
            {activeTab === "effects" && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <h3 className={styles.sectionTitle}>Profile Card Effects</h3>
                  <span className={styles.sectionHint}>
                    {PROFILE_EFFECT_OPTIONS.length} overlays
                  </span>
                </div>
                <div className={styles.effectsGrid}>
                  {PROFILE_EFFECT_OPTIONS.map((opt) => {
                    const active = draft.style.profileEffect === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={
                          active
                            ? `${styles.optionCard} ${styles.optionCardActive}`
                            : styles.optionCard
                        }
                        onClick={() =>
                          updateStyle({ profileEffect: opt.id, presetId: null })
                        }
                      >
                        <div className={styles.miniEffectBox}>
                          {opt.id !== "none" && (
                            <>
                              <span
                                className={`${styles.miniEffectMote} ${styles.miniEffectMoteAnimated}`}
                                style={{
                                  background: opt.swatch,
                                  top: "20%",
                                  left: "22%",
                                }}
                              />
                              <span
                                className={`${styles.miniEffectMote} ${styles.miniEffectMoteAnimated}`}
                                style={{
                                  background: opt.swatch,
                                  top: "52%",
                                  left: "52%",
                                  animationDelay: "0.4s",
                                }}
                              />
                              <span
                                className={`${styles.miniEffectMote} ${styles.miniEffectMoteAnimated}`}
                                style={{
                                  background: opt.swatch,
                                  top: "28%",
                                  left: "76%",
                                  animationDelay: "0.8s",
                                }}
                              />
                            </>
                          )}
                        </div>
                        <span className={styles.optionTitle}>{opt.label}</span>
                        <span className={styles.optionDesc}>{opt.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 5: BANNER & BG */}
            {activeTab === "banner" && (
              <>
                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Banner Mode</h3>
                  <div className={styles.chipRow}>
                    {BANNER_MODE_OPTIONS.map((opt) => {
                      const active = draft.style.bannerMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={
                            active
                              ? `${styles.chipBtn} ${styles.chipBtnActive}`
                              : styles.chipBtn
                          }
                          onClick={() =>
                            updateStyle({ bannerMode: opt.id, presetId: null })
                          }
                        >
                          {opt.id === "image" ? "Image / GIF" : opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {draft.style.bannerMode === "image" && (
                    <div className={styles.field}>
                      <div className={styles.chipRow}>
                        <button
                          type="button"
                          className={styles.btnGhost}
                          onClick={() => bannerFileRef.current?.click()}
                        >
                          <Upload size={14} />
                          Upload banner
                        </button>
                        {draft.bannerUrl && (
                          <button
                            type="button"
                            className={styles.btnGhost}
                            onClick={() =>
                              setDraft((prev) => ({ ...prev, bannerUrl: null }))
                            }
                          >
                            <Trash2 size={14} />
                            Clear
                          </button>
                        )}
                      </div>
                      <input
                        ref={bannerFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        hidden
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleBannerUpload(file);
                          e.target.value = "";
                        }}
                      />
                      <label className={styles.label} htmlFor="studio-banner-url">
                        Banner HTTPS URL
                      </label>
                      <input
                        id="studio-banner-url"
                        type="url"
                        className={styles.input}
                        placeholder="https://example.com/banner.webp"
                        value={
                          draft.bannerUrl && !draft.bannerUrl.startsWith("data:")
                            ? draft.bannerUrl
                            : ""
                        }
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            bannerUrl: e.target.value.trim() || null,
                          }))
                        }
                      />
                      <span className={styles.label}>Focal position</span>
                      <div className={styles.chipRow}>
                        {BANNER_POSITION_OPTIONS.map((pos) => {
                          const active = draft.style.bannerPosition === pos.id;
                          return (
                            <button
                              key={pos.id}
                              type="button"
                              className={
                                active
                                  ? `${styles.chipBtn} ${styles.chipBtnActive}`
                                  : styles.chipBtn
                              }
                              onClick={() => updateStyle({ bannerPosition: pos.id })}
                            >
                              {pos.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {draft.style.bannerMode === "gradient" && (
                    <div className={styles.section}>
                      <div className={styles.fieldGrid2}>
                        <div className={styles.field}>
                          <span className={styles.label}>From</span>
                          <label className={styles.colorControl}>
                            <input
                              type="color"
                              aria-label="Banner gradient from colour"
                              className={styles.colorSwatchInput}
                              value={draft.style.bannerGradient.from}
                              onChange={(e) =>
                                updateStyle({
                                  presetId: null,
                                  bannerGradient: {
                                    ...draft.style.bannerGradient,
                                    from: e.target.value,
                                  },
                                })
                              }
                            />
                            <span className={styles.monoHex}>
                              {draft.style.bannerGradient.from}
                            </span>
                          </label>
                        </div>

                        <div className={styles.field}>
                          <span className={styles.label}>To</span>
                          <label className={styles.colorControl}>
                            <input
                              type="color"
                              aria-label="Banner gradient to colour"
                              className={styles.colorSwatchInput}
                              value={draft.style.bannerGradient.to}
                              onChange={(e) =>
                                updateStyle({
                                  presetId: null,
                                  bannerGradient: {
                                    ...draft.style.bannerGradient,
                                    to: e.target.value,
                                  },
                                })
                              }
                            />
                            <span className={styles.monoHex}>
                              {draft.style.bannerGradient.to}
                            </span>
                          </label>
                        </div>
                      </div>

                      <div className={styles.field}>
                        <span className={styles.label}>Midpoint (optional)</span>
                        <div className={styles.inputRow}>
                          <label className={styles.colorControl}>
                            <input
                              type="color"
                              aria-label="Banner gradient via colour"
                              className={styles.colorSwatchInput}
                              value={draft.style.bannerGradient.via ?? "#4c1d95"}
                              onChange={(e) =>
                                updateStyle({
                                  presetId: null,
                                  bannerGradient: {
                                    ...draft.style.bannerGradient,
                                    via: e.target.value,
                                  },
                                })
                              }
                            />
                            <span className={styles.monoHex}>
                              {draft.style.bannerGradient.via ?? "Off"}
                            </span>
                          </label>
                          {draft.style.bannerGradient.via && (
                            <button
                              type="button"
                              className={styles.btnGhost}
                              onClick={() =>
                                updateStyle({
                                  bannerGradient: {
                                    from: draft.style.bannerGradient.from,
                                    to: draft.style.bannerGradient.to,
                                    angle: draft.style.bannerGradient.angle,
                                  },
                                })
                              }
                            >
                              Remove via
                            </button>
                          )}
                        </div>
                      </div>

                      <div className={styles.field}>
                        <div className={styles.sectionHeader}>
                          <label className={styles.label} htmlFor="studio-banner-angle">
                            Angle
                          </label>
                          <span className={styles.monoHex}>
                            {draft.style.bannerGradient.angle}°
                          </span>
                        </div>
                        <input
                          id="studio-banner-angle"
                          type="range"
                          min={0}
                          max={360}
                          step={5}
                          className={styles.rangeInput}
                          value={draft.style.bannerGradient.angle}
                          onChange={(e) =>
                            updateStyle({
                              presetId: null,
                              bannerGradient: {
                                ...draft.style.bannerGradient,
                                angle: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {draft.style.bannerMode === "animated" && (
                    <div className={styles.effectsGrid}>
                      {BANNER_ANIMATED_OPTIONS.map((opt) => {
                        const active = draft.style.bannerAnimated === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className={
                              active
                                ? `${styles.optionCard} ${styles.optionCardActive}`
                                : styles.optionCard
                            }
                            onClick={() =>
                              updateStyle({
                                bannerAnimated: opt.id,
                                presetId: null,
                              })
                            }
                          >
                            <div
                              className={styles.optionSwatchBar}
                              style={{ background: opt.swatch }}
                            />
                            <span className={styles.optionTitle}>{opt.label}</span>
                            <span className={styles.optionDesc}>{opt.description}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Banner Pattern Overlay</h3>
                  <div className={styles.chipRow}>
                    {BANNER_PATTERN_OPTIONS.map((opt) => {
                      const active = draft.style.bannerPattern === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={
                            active
                              ? `${styles.chipBtn} ${styles.chipBtnActive}`
                              : styles.chipBtn
                          }
                          onClick={() =>
                            updateStyle({ bannerPattern: opt.id, presetId: null })
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Card Background Effect</h3>
                  <div className={styles.effectsGrid}>
                    {BACKGROUND_EFFECT_OPTIONS.map((opt) => {
                      const active = draft.style.backgroundEffect === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={
                            active
                              ? `${styles.optionCard} ${styles.optionCardActive}`
                              : styles.optionCard
                          }
                          onClick={() =>
                            updateStyle({
                              backgroundEffect: opt.id,
                              presetId: null,
                            })
                          }
                        >
                          <div
                            className={styles.optionSwatchBar}
                            style={{ background: opt.swatch, height: 32 }}
                          />
                          <span className={styles.optionTitle}>{opt.label}</span>
                          <span className={styles.optionDesc}>{opt.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Card Background Image</h3>
                  <div className={styles.chipRow}>
                    <button
                      type="button"
                      className={styles.btnGhost}
                      onClick={() => bgFileRef.current?.click()}
                    >
                      <Upload size={14} />
                      Upload image
                    </button>
                    {draft.style.backgroundImageUrl && (
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => updateStyle({ backgroundImageUrl: null })}
                      >
                        <Trash2 size={14} />
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    ref={bgFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleBgImageUpload(file);
                      e.target.value = "";
                    }}
                  />
                  <input
                    type="url"
                    aria-label="Card background HTTPS URL"
                    className={styles.input}
                    placeholder="https://example.com/backdrop.webp"
                    value={
                      draft.style.backgroundImageUrl &&
                      !draft.style.backgroundImageUrl.startsWith("data:")
                        ? draft.style.backgroundImageUrl
                        : ""
                    }
                    onChange={(e) =>
                      updateStyle({
                        backgroundImageUrl: e.target.value.trim() || null,
                      })
                    }
                  />
                  <div className={styles.fieldGrid2}>
                    <div className={styles.field}>
                      <div className={styles.sectionHeader}>
                        <label className={styles.label} htmlFor="studio-bg-blur">
                          Blur
                        </label>
                        <span className={styles.monoHex}>
                          {draft.style.backgroundBlur}px
                        </span>
                      </div>
                      <input
                        id="studio-bg-blur"
                        type="range"
                        min={0}
                        max={20}
                        step={1}
                        className={styles.rangeInput}
                        value={draft.style.backgroundBlur}
                        onChange={(e) =>
                          updateStyle({ backgroundBlur: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className={styles.field}>
                      <div className={styles.sectionHeader}>
                        <label className={styles.label} htmlFor="studio-bg-dim">
                          Dim
                        </label>
                        <span className={styles.monoHex}>
                          {draft.style.backgroundDim}%
                        </span>
                      </div>
                      <input
                        id="studio-bg-dim"
                        type="range"
                        min={30}
                        max={85}
                        step={1}
                        className={styles.rangeInput}
                        value={draft.style.backgroundDim}
                        onChange={(e) =>
                          updateStyle({ backgroundDim: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* TAB 6: COLOURS & CARD */}
            {activeTab === "card" && (
              <>
                <div className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h3 className={styles.sectionTitle}>Two-Tone Colour Pairs</h3>
                    <span className={styles.sectionHint}>
                      {PROFILE_TWO_TONE_PAIRS.length} curated palettes
                    </span>
                  </div>
                  <div className={styles.pairsGrid}>
                    {PROFILE_TWO_TONE_PAIRS.map((pair) => {
                      const active =
                        draft.style.primaryColor.toLowerCase() ===
                          pair.primary.toLowerCase() &&
                        draft.style.secondaryColor.toLowerCase() ===
                          pair.secondary.toLowerCase();
                      return (
                        <button
                          key={pair.id}
                          type="button"
                          title={pair.label}
                          aria-label={pair.label}
                          className={
                            active
                              ? `${styles.pairBtn} ${styles.pairBtnActive}`
                              : styles.pairBtn
                          }
                          style={{
                            background: `linear-gradient(135deg, ${pair.primary} 50%, ${pair.secondary} 50%)`,
                          }}
                          onClick={() =>
                            updateStyle({
                              primaryColor: pair.primary,
                              secondaryColor: pair.secondary,
                              presetId: null,
                            })
                          }
                        />
                      );
                    })}
                  </div>

                  <div className={styles.fieldGrid2}>
                    <div className={styles.field}>
                      <span className={styles.label}>Primary</span>
                      <label className={styles.colorControl}>
                        <input
                          type="color"
                          aria-label="Primary card colour"
                          className={styles.colorSwatchInput}
                          value={draft.style.primaryColor}
                          onChange={(e) =>
                            updateStyle({
                              primaryColor: e.target.value,
                              presetId: null,
                            })
                          }
                        />
                        <span className={styles.monoHex}>
                          {draft.style.primaryColor}
                        </span>
                      </label>
                    </div>

                    <div className={styles.field}>
                      <span className={styles.label}>Secondary</span>
                      <label className={styles.colorControl}>
                        <input
                          type="color"
                          aria-label="Secondary card colour"
                          className={styles.colorSwatchInput}
                          value={draft.style.secondaryColor}
                          onChange={(e) =>
                            updateStyle({
                              secondaryColor: e.target.value,
                              presetId: null,
                            })
                          }
                        />
                        <span className={styles.monoHex}>
                          {draft.style.secondaryColor}
                        </span>
                      </label>
                    </div>
                  </div>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Card Material</h3>
                  <div className={styles.chipRow}>
                    {PROFILE_CARD_STYLE_OPTIONS.map((opt) => {
                      const active = draft.style.cardStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={
                            active
                              ? `${styles.chipBtn} ${styles.chipBtnActive}`
                              : styles.chipBtn
                          }
                          onClick={() =>
                            updateStyle({ cardStyle: opt.id, presetId: null })
                          }
                        >
                          <span
                            className={styles.chipDot}
                            style={{ background: opt.swatch }}
                          />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Border Style</h3>
                  <div className={styles.chipRow}>
                    {PROFILE_BORDER_STYLE_OPTIONS.map((opt) => {
                      const active = draft.style.borderStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={
                            active
                              ? `${styles.chipBtn} ${styles.chipBtnActive}`
                              : styles.chipBtn
                          }
                          onClick={() =>
                            updateStyle({ borderStyle: opt.id, presetId: null })
                          }
                        >
                          <span
                            className={styles.chipDot}
                            style={{ background: opt.swatch }}
                          />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <label className={styles.sectionTitle} htmlFor="studio-opacity">
                      Surface Opacity
                    </label>
                    <span className={styles.monoHex}>
                      {draft.style.surfaceOpacity}%
                    </span>
                  </div>
                  <input
                    id="studio-opacity"
                    type="range"
                    min={75}
                    max={100}
                    step={1}
                    className={styles.rangeInput}
                    value={draft.style.surfaceOpacity}
                    onChange={(e) =>
                      updateStyle({ surfaceOpacity: Number(e.target.value) })
                    }
                  />
                </div>

                <div className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h3 className={styles.sectionTitle}>Featured Badges</h3>
                    <span className={styles.sectionHint}>
                      {draft.style.featuredBadges.length} / 6 selected
                    </span>
                  </div>
                  <div className={styles.chipRow}>
                    {FEATURED_BADGE_CHOICES.map((badge) => {
                      const active = draft.style.featuredBadges.includes(badge.id);
                      const disabled =
                        !active && draft.style.featuredBadges.length >= 6;
                      return (
                        <button
                          key={badge.id}
                          type="button"
                          disabled={disabled}
                          className={
                            active
                              ? `${styles.chipBtn} ${styles.chipBtnActive}`
                              : styles.chipBtn
                          }
                          onClick={() => toggleBadge(badge.id)}
                        >
                          {active && <Check size={12} />}
                          {badge.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Layout Density</h3>
                  <div className={styles.chipRow} role="radiogroup" aria-label="Layout density">
                    {(["spacious", "compact"] as const).map((density) => {
                      const active = draft.style.layoutDensity === density;
                      return (
                        <button
                          key={density}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={
                            active
                              ? `${styles.chipBtn} ${styles.chipBtnActive}`
                              : styles.chipBtn
                          }
                          onClick={() => updateStyle({ layoutDensity: density })}
                        >
                          {density === "spacious" ? "Spacious" : "Compact"}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Floating Unsaved Changes Bar */}
          {isDirty && (
            <div className={styles.unsavedBar} role="status" aria-live="polite">
              <div className={styles.unsavedCopy}>
                <span className={styles.unsavedText}>
                  Careful — you have unsaved changes!
                </span>
                {error && (
                  <span className={styles.errorText} role="alert">
                    {error}
                  </span>
                )}
              </div>
              <div className={styles.unsavedActions}>
                <button
                  type="button"
                  className={styles.btnGhost}
                  onClick={handleResetUnsaved}
                  disabled={saving}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={() => void handleSave()}
                  disabled={saving}
                >
                  {saving && <Loader2 size={14} className="animate-spin" />}
                  Save Changes
                </button>
              </div>
            </div>
          )}

          {!isDirty && error && (
            <div className={styles.unsavedBar} role="alert">
              <span className={styles.errorText}>{error}</span>
            </div>
          )}
        </div>

        {/* Right Column: Live Sticky Preview */}
        <div className={styles.previewCol}>
          <div className={styles.previewHeader}>
            <span className={styles.previewEyebrow}>Live Preview</span>
          </div>
          <div className={styles.previewStage}>
            <div className={styles.previewStageInner}>{renderPreview(draft)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
