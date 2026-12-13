"use client";

import React, { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowLeftRight,
  Check,
  Gauge,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  User as UserIcon,
  WandSparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import { invalidateClientCache } from "@/lib/client-data-cache";
import { getContrastRatio, isDarkColor } from "@/lib/color-utils";
import { isClearOrSafeImageAddress } from "@/lib/image-address";
import {
  ACCENT_SWATCHES_DARK,
  ACCENT_SWATCHES_LIGHT,
  AVATAR_DECORATION_CATEGORIES,
  AVATAR_DECORATION_OPTIONS,
  BACKGROUND_EFFECT_CATEGORIES,
  BACKGROUND_EFFECT_OPTIONS,
  BANNER_ANIMATED_CATEGORIES,
  BANNER_ANIMATED_OPTIONS,
  BANNER_GRADIENT_PRESETS,
  BANNER_MODE_OPTIONS,
  BANNER_PATTERN_CATEGORIES,
  BANNER_PATTERN_OPTIONS,
  BANNER_POSITION_OPTIONS,
  CARD_RADIUS_OPTIONS,
  CUSTOM_TAG_ICONS,
  DEFAULT_PROFILE_STYLE,
  EFFECT_DENSITY_OPTIONS,
  MOTION_SPEED_OPTIONS,
  NAME_EFFECT_CATEGORIES,
  NAME_EFFECT_OPTIONS,
  NAME_FONT_OPTIONS,
  PROFILE_AVATAR_SHAPE_OPTIONS,
  PROFILE_BORDER_STYLE_CATEGORIES,
  PROFILE_BORDER_STYLE_OPTIONS,
  PROFILE_CARD_STYLE_CATEGORIES,
  PROFILE_CARD_STYLE_OPTIONS,
  PROFILE_EFFECT_CATEGORIES,
  PROFILE_EFFECT_OPTIONS,
  PROFILE_PALETTE_FAMILIES,
  PROFILE_PRESET_COLLECTIONS,
  PROFILE_STYLE_PRESETS,
  PROFILE_TWO_TONE_PAIRS,
  applyProfilePreset,
  bannerGradientCss,
  compileProfileStyleVars,
  extractProfileStyle,
  mergeProfileStyleIntoCharacterConfig,
  randomizeProfileStyle,
  sanitizeProfileStyle,
  type CustomTagIconId,
  type ProfileStyleConfig,
  type ProfileStyleOptionMeta,
} from "@/lib/profile-style";
import {
  CustomTagIcon,
  DecoratedAvatar,
  ProfileBackgroundLayer,
  ProfileBanner,
  ProfileEffectLayer,
  ProfileMiniCard,
  StyledDisplayName,
  profileCardSkinClass,
} from "./ProfileVisuals";
import { LazyMount, Segmented, StudioGallery } from "./StudioGallery";
import { cx } from "./visuals/art";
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

type StudioTabId = "presets" | "identity" | "decorations" | "effects" | "banner" | "card";

const STUDIO_TABS: ReadonlyArray<{
  id: StudioTabId;
  label: string;
  Icon: React.ComponentType<{ size?: number }>;
}> = [
  { id: "presets", label: "Presets", Icon: WandSparkles },
  { id: "identity", label: "Identity", Icon: UserIcon },
  { id: "decorations", label: "Decorations", Icon: Sparkles },
  { id: "effects", label: "Effects", Icon: Layers },
  { id: "banner", label: "Banner & BG", Icon: ImageIcon },
  { id: "card", label: "Colours & Card", Icon: Palette },
];

const STATUS_EMOJIS = [
  "", "📚", "🎧", "🔥", "⚡", "☕", "🌙", "🎯", "✨", "🧠", "💪", "📝",
  "🧪", "🎨", "🎮", "🌸", "🍵", "💤", "🚀", "🏆", "🌧️", "🌿", "🦊", "💜",
];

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

const PRESET_ITEMS: readonly ProfileStyleOptionMeta<string>[] = PROFILE_STYLE_PRESETS.map((p) => ({
  id: p.id,
  label: p.label,
  description: p.description,
  swatch: p.swatch,
  accentPreview: p.accentPreview,
  category: p.collection,
}));

const SHAPE_ITEMS = PROFILE_AVATAR_SHAPE_OPTIONS;
const FONT_ITEMS = NAME_FONT_OPTIONS;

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

function cloneStyle(style: ProfileStyleConfig): ProfileStyleConfig {
  return {
    ...style,
    bannerGradient: { ...style.bannerGradient },
    customTag: style.customTag ? { ...style.customTag } : null,
    featuredBadges: [...style.featuredBadges],
  };
}

function cloneDraft(draft: ProfileStudioDraft): ProfileStudioDraft {
  return {
    avatarUrl: draft.avatarUrl,
    bannerUrl: draft.bannerUrl,
    bio: draft.bio,
    socialLinks: { ...draft.socialLinks },
    style: cloneStyle(draft.style),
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

const sameHex = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").toLowerCase() === (b ?? "").toLowerCase();

// ─── Small building blocks ───────────────────────────────────────────────────

function ColorField({
  label,
  value,
  fallback,
  onChange,
  onClear,
}: {
  label: string;
  value: string | null;
  fallback: string;
  onChange: (hex: string) => void;
  onClear?: () => void;
}) {
  return (
    <div className={styles.colorField}>
      <span className={styles.label}>{label}</span>
      <div className={styles.inputRow}>
        <label className={styles.colorControl}>
          <span className={styles.colorWell} style={{ background: value ?? fallback }} aria-hidden="true" />
          <input
            type="color"
            aria-label={label}
            className={styles.colorSwatchInput}
            value={value ?? fallback}
            onChange={(e) => onChange(e.target.value)}
          />
          <span className={styles.monoHex}>{value ?? "Auto"}</span>
        </label>
        {onClear && value && (
          <button type="button" className={styles.btnGhostSm} onClick={onClear}>
            Auto
          </button>
        )}
      </div>
    </div>
  );
}

function SwatchRow({
  label,
  swatches,
  value,
  onPick,
  autoLabel,
  onAuto,
}: {
  label: string;
  swatches: readonly string[];
  value: string | null;
  onPick: (hex: string) => void;
  autoLabel?: string;
  onAuto?: () => void;
}) {
  return (
    <div className={styles.swatchRow} role="group" aria-label={label}>
      {onAuto && (
        <button
          type="button"
          className={cx(styles.swatchAuto, value === null && styles.swatchActive)}
          aria-pressed={value === null}
          onClick={onAuto}
        >
          {autoLabel ?? "Auto"}
        </button>
      )}
      {swatches.map((hex) => {
        const active = sameHex(value, hex);
        return (
          <button
            key={hex}
            type="button"
            className={cx(styles.swatch, active && styles.swatchActive)}
            style={{ background: hex }}
            aria-label={`${label} ${hex}`}
            aria-pressed={active}
            onClick={() => onPick(hex)}
          >
            {active && <Check size={11} strokeWidth={3} color={isDarkColor(hex) ? "#fff" : "#0f172a"} />}
          </button>
        );
      })}
    </div>
  );
}

function RangeField({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (n: number) => void;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className={styles.field}>
      <div className={styles.rangeHeader}>
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
        <span className={styles.monoHex}>
          {value}
          {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        className={styles.rangeInput}
        style={{ "--fill": `${pct}%` } as CSSProperties}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function SpeedIcon({ level }: { level: number }) {
  return (
    <span className={styles.speedIcon} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className={cx(styles.speedBar, i < level && styles.speedBarOn)} />
      ))}
    </span>
  );
}

// ─── Studio ──────────────────────────────────────────────────────────────────

/** Wall clock for undo coalescing; only read inside event handlers. */
const historyClock = () => Date.now();

export function ProfileCustomizationStudio({
  user,
  onClose,
  onSaved,
  renderPreview,
}: ProfileCustomizationStudioProps) {
  const { refreshStats } = useAuth();
  const [savedBaseline, setSavedBaseline] = useState<ProfileStudioDraft>(() => buildInitialDraft(user));
  const [draft, setDraft] = useState<ProfileStudioDraft>(() => cloneDraft(buildInitialDraft(user)));
  const [activeTab, setActiveTab] = useState<StudioTabId>("presets");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [past, setPast] = useState<ProfileStyleConfig[]>([]);
  const [future, setFuture] = useState<ProfileStyleConfig[]>([]);
  const [previewMotion, setPreviewMotion] = useState(true);
  const [paletteFamily, setPaletteFamily] = useState<string>("all");
  // Narrow screens show one pane at a time (editor or live preview); wide screens show both.
  const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");
  const lastPushRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const avatarFileRef = useRef<HTMLInputElement | null>(null);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);
  const bgFileRef = useRef<HTMLInputElement | null>(null);

  const style = draft.style;
  const displayName = user.name || user.username || "Scholar";

  const isDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(savedBaseline), [draft, savedBaseline]);
  const vars = useMemo(() => compileProfileStyleVars(style), [style]);
  const contrast = useMemo(() => getContrastRatio(vars["--ps-ink"], style.primaryColor), [vars, style.primaryColor]);
  const darkSurface = isDarkColor(style.primaryColor);
  const activePreset = PROFILE_STYLE_PRESETS.find((p) => p.id === style.presetId);

  // History: style edits within 450ms coalesce into one undo step (sliders, pickers).
  const commitStyle = (next: ProfileStyleConfig) => {
    setError(null);
    const now = historyClock();
    if (now - lastPushRef.current > 450) {
      const snapshot = cloneStyle(draft.style);
      setPast((p) => [...p.slice(-59), snapshot]);
    }
    lastPushRef.current = now;
    setFuture([]);
    setDraft((prev) => ({ ...prev, style: next }));
  };

  const updateStyle = (
    updater: Partial<ProfileStyleConfig> | ((prev: ProfileStyleConfig) => ProfileStyleConfig)
  ) => {
    const next = typeof updater === "function" ? updater(draft.style) : { ...draft.style, ...updater };
    commitStyle(next);
  };

  /** Edits that leave a preset's look mark the look as custom. */
  const tweak = (patch: Partial<ProfileStyleConfig>) => updateStyle({ ...patch, presetId: null });

  const undo = () => {
    if (past.length === 0) return;
    const prevStyle = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture((f) => [cloneStyle(draft.style), ...f].slice(0, 60));
    lastPushRef.current = 0;
    setDraft((d) => ({ ...d, style: prevStyle }));
  };

  const redo = () => {
    if (future.length === 0) return;
    const [nextStyle, ...rest] = future;
    setFuture(rest);
    setPast((p) => [...p.slice(-59), cloneStyle(draft.style)]);
    lastPushRef.current = 0;
    setDraft((d) => ({ ...d, style: nextStyle }));
  };

  const shortcutsRef = useRef({ undo, redo });
  useEffect(() => {
    shortcutsRef.current = { undo, redo };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      e.preventDefault();
      if (e.shiftKey) shortcutsRef.current.redo();
      else shortcutsRef.current.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo?.({ top: 0, behavior: "instant" });
  }, [activeTab]);

  // The tab bar scrolls sideways on phones; keep the chosen section in view.
  useEffect(() => {
    document
      .getElementById(`studio-tab-${activeTab}`)
      ?.scrollIntoView?.({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [activeTab]);

  const handleRandomize = () => commitStyle(randomizeProfileStyle(draft.style));

  const handleResetToDefaultStyle = () =>
    commitStyle(applyProfilePreset(sanitizeProfileStyle(DEFAULT_PROFILE_STYLE), draft.style));

  const handleResetUnsaved = () => {
    setError(null);
    setPast((p) => [...p.slice(-59), cloneStyle(draft.style)]);
    setFuture([]);
    setDraft(cloneDraft(savedBaseline));
  };

  const handleAvatarUpload = async (file: File) => {
    setError(null);
    try {
      const dataUrl = await processMediaUpload(file, { maxDim: 512, maxGifBytes: 3 * 1024 * 1024 });
      setDraft((prev) => ({ ...prev, avatarUrl: dataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload avatar.");
    }
  };

  const handleBannerUpload = async (file: File) => {
    setError(null);
    try {
      const dataUrl = await processMediaUpload(file, { maxDim: 1280, maxGifBytes: 4 * 1024 * 1024 });
      setDraft((prev) => ({ ...prev, bannerUrl: dataUrl, style: { ...prev.style, bannerMode: "image" } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload banner.");
    }
  };

  const handleBgImageUpload = async (file: File) => {
    setError(null);
    try {
      const dataUrl = await processMediaUpload(file, { maxDim: 1280, maxGifBytes: null });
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
    const nextCharacterConfig = mergeProfileStyleIntoCharacterConfig(user.characterConfig, sanitizedStyle);
    const normalizedLinks = normalizeLinksPayload(draft.socialLinks);
    const bioPayload = draft.bio.trim() ? draft.bio.trim().slice(0, 500) : null;

    setSaving(true);
    try {
      const res = await fetchWithTimeout(
        (input, init) =>
          apiFetch(
            typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url,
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

      const returnedConfig = data.characterConfig ?? data.user?.characterConfig ?? nextCharacterConfig;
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

  const currentTagIcon: CustomTagIconId = style.customTag?.icon ?? "sparkles";
  const currentTagText = style.customTag?.text ?? "";
  const nameUsesColors =
    (NAME_EFFECT_OPTIONS as readonly ProfileStyleOptionMeta[]).find((o) => o.id === style.nameEffect)?.usesColors ?? false;

  const toggleBadge = (badgeId: string) => {
    updateStyle((prev) => {
      const exists = prev.featuredBadges.includes(badgeId);
      if (exists) return { ...prev, featuredBadges: prev.featuredBadges.filter((b) => b !== badgeId) };
      if (prev.featuredBadges.length >= 6) return prev;
      return { ...prev, featuredBadges: [...prev.featuredBadges, badgeId] };
    });
  };

  const cardVars = vars as CSSProperties;
  const previewWith = (patch: Partial<ProfileStyleConfig>): ProfileStyleConfig => ({ ...style, ...patch });

  const avatarFor = (patch: Partial<ProfileStyleConfig>, size = 48) => (
    <DecoratedAvatar
      avatarUrl={draft.avatarUrl}
      name={user.name}
      username={user.username}
      size={size}
      style={previewWith(patch)}
      plate
      plateWidth={2}
    />
  );

  const motionControls = (
    <div className={styles.controlStrip}>
      <div className={styles.controlGroup}>
        <span className={styles.controlLabel}>
          <Gauge size={13} aria-hidden="true" /> Motion
        </span>
        <Segmented
          label="Motion speed"
          value={style.motionSpeed}
          onChange={(id) => updateStyle({ motionSpeed: id })}
          options={MOTION_SPEED_OPTIONS.map((o, i) => ({ id: o.id, label: o.label, hint: o.description, icon: <SpeedIcon level={i + 1} /> }))}
        />
      </div>
    </div>
  );

  // ─── Tab panels ───────────────────────────────────────────────────────────

  const presetsPanel = (
    <StudioGallery
      title="Curated looks"
      hint={`${PROFILE_STYLE_PRESETS.length} complete themes · keeps your tag & status`}
      items={PRESET_ITEMS}
      categories={PROFILE_PRESET_COLLECTIONS}
      activeId={style.presetId ?? ""}
      size="lg"
      onSelect={(id) => {
        const preset = PROFILE_STYLE_PRESETS.find((p) => p.id === id);
        if (preset) commitStyle(applyProfilePreset(preset.style, draft.style));
      }}
      renderPreview={(item) => {
        const preset = PROFILE_STYLE_PRESETS.find((p) => p.id === item.id);
        if (!preset) return null;
        return (
          <ProfileMiniCard
            style={applyProfilePreset(preset.style, style)}
            name={displayName}
            username={user.username}
            avatarUrl={draft.avatarUrl}
            caption={`@${user.username}`}
          />
        );
      }}
    />
  );

  const identityPanel = (
    <>
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Avatar</h3>
          <span className={styles.sectionHint}>PNG, JPEG, WebP or GIF</span>
        </div>
        <div className={styles.avatarRow}>
          <div className={styles.avatarStage} style={cardVars}>
            <DecoratedAvatar
              avatarUrl={draft.avatarUrl}
              name={user.name}
              username={user.username}
              size={72}
              style={style}
              plate
              plateWidth={3}
            />
          </div>
          <div className={styles.avatarControls}>
            <div className={styles.chipRow}>
              <button type="button" className={styles.btnGhost} onClick={() => avatarFileRef.current?.click()}>
                <Upload size={14} />
                Upload avatar
              </button>
              {draft.avatarUrl && (
                <button type="button" className={styles.btnGhost} onClick={() => setDraft((prev) => ({ ...prev, avatarUrl: null }))}>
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
            <input
              id="studio-avatar-url"
              type="url"
              aria-label="Avatar HTTPS URL"
              className={styles.input}
              placeholder="…or paste https://example.com/avatar.png"
              value={draft.avatarUrl && !draft.avatarUrl.startsWith("data:") ? draft.avatarUrl : ""}
              onChange={(e) => setDraft((prev) => ({ ...prev, avatarUrl: e.target.value.trim() || null }))}
            />
          </div>
        </div>
      </section>

      <StudioGallery
        title="Avatar shape"
        items={SHAPE_ITEMS}
        activeId={style.avatarShape}
        onSelect={(id) => tweak({ avatarShape: id })}
        size="sm"
        searchable={false}
        renderPreview={(item) => (
          <span className={styles.previewCenter} style={cardVars}>
            {avatarFor({ avatarShape: item.id, avatarDecoration: "none" }, 40)}
          </span>
        )}
      />

      <StudioGallery
        title="Name style"
        hint={`${NAME_EFFECT_OPTIONS.length} animated inks`}
        items={NAME_EFFECT_OPTIONS}
        categories={NAME_EFFECT_CATEGORIES}
        activeId={style.nameEffect}
        onSelect={(id) => tweak({ nameEffect: id })}
        size="md"
        showDescriptions={false}
        renderPreview={(item) => (
          <span className={cx(styles.previewSurface, styles.previewCenter)} style={cardVars}>
            <StyledDisplayName name={displayName} style={previewWith({ nameEffect: item.id, customTag: null })} className={styles.namePreview} />
          </span>
        )}
      />

      <StudioGallery
        title="Name font"
        items={FONT_ITEMS}
        activeId={style.nameFont}
        onSelect={(id) => tweak({ nameFont: id })}
        size="md"
        searchable={false}
        showDescriptions={false}
        renderPreview={(item) => {
          const fontVars = compileProfileStyleVars(previewWith({ nameFont: item.id })) as CSSProperties;
          return (
            <span className={cx(styles.previewSurface, styles.previewCenter)} style={fontVars}>
              <StyledDisplayName name={displayName} style={previewWith({ nameFont: item.id, customTag: null })} className={styles.namePreview} />
            </span>
          );
        }}
      />

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Name colours</h3>
          <span className={styles.sectionHint}>
            {nameUsesColors ? "Contrast is protected automatically" : "This style brings its own colours"}
          </span>
        </div>
        <div className={cx(styles.stack, !nameUsesColors && styles.dimmed)}>
          <SwatchRow
            label="Name colour"
            swatches={darkSurface ? ACCENT_SWATCHES_DARK : ACCENT_SWATCHES_LIGHT}
            value={style.nameColor}
            onPick={(hex) => tweak({ nameColor: hex })}
            onAuto={() => tweak({ nameColor: null })}
          />
          <SwatchRow
            label="Name gradient end"
            swatches={darkSurface ? ACCENT_SWATCHES_DARK : ACCENT_SWATCHES_LIGHT}
            value={style.nameColorEnd}
            onPick={(hex) => tweak({ nameColorEnd: hex })}
            onAuto={() => tweak({ nameColorEnd: null })}
          />
          <div className={styles.fieldGrid2}>
            <ColorField label="Name primary colour" value={style.nameColor} fallback="#a78bfa" onChange={(hex) => tweak({ nameColor: hex })} onClear={() => tweak({ nameColor: null })} />
            <ColorField label="Name gradient end" value={style.nameColorEnd} fallback="#f472b6" onChange={(hex) => tweak({ nameColorEnd: hex })} onClear={() => tweak({ nameColorEnd: null })} />
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Pronouns &amp; guild tag</h3>
          <span className={styles.sectionHint}>{CUSTOM_TAG_ICONS.length} tag icons</span>
        </div>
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
              value={style.pronouns}
              onChange={(e) => updateStyle({ pronouns: e.target.value })}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="studio-tag-text">
              Guild tag (max 8)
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
                  updateStyle({ customTag: text ? { icon: currentTagIcon, text } : null });
                }}
              />
              {style.customTag && (
                <button type="button" className={styles.btnGhostSm} onClick={() => updateStyle({ customTag: null })}>
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
        <div className={styles.tagPreview} style={cardVars}>
          <StyledDisplayName
            name={displayName}
            style={previewWith({ customTag: { icon: currentTagIcon, text: currentTagText || "SYLF" } })}
            tagSize="md"
          />
        </div>
        <div className={styles.iconGrid} role="group" aria-label="Tag icon">
          {CUSTOM_TAG_ICONS.map((iconId) => {
            const active = currentTagIcon === iconId;
            return (
              <button
                key={iconId}
                type="button"
                aria-label={`Tag icon ${iconId}`}
                aria-pressed={active}
                className={cx(styles.iconBtn, active && styles.iconBtnActive)}
                onClick={() => updateStyle({ customTag: { icon: iconId, text: currentTagText || "SYLF" } })}
              >
                <CustomTagIcon icon={iconId} size={15} />
              </button>
            );
          })}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Status &amp; bio</h3>
          <span className={styles.sectionHint}>{draft.bio.length} / 500</span>
        </div>
        <div className={styles.emojiChipRow} role="group" aria-label="Status emoji">
          {STATUS_EMOJIS.map((em) => {
            const active = style.statusEmoji === em;
            return (
              <button
                key={em || "none"}
                type="button"
                className={cx(styles.emojiBtn, active && styles.emojiBtnActive)}
                onClick={() => updateStyle({ statusEmoji: em })}
                aria-label={em ? `Emoji ${em}` : "No emoji"}
                aria-pressed={active}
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
          value={style.statusText}
          onChange={(e) => updateStyle({ statusText: e.target.value })}
        />
        <textarea
          id="studio-bio"
          aria-label="Bio"
          className={styles.textarea}
          maxLength={500}
          placeholder="Tell fellow scholars what you are studying..."
          value={draft.bio}
          onChange={(e) => setDraft((prev) => ({ ...prev, bio: e.target.value.slice(0, 500) }))}
        />
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Social links</h3>
        <div className={styles.fieldGrid2}>
          {SOCIAL_LINK_FIELDS.map((item) => (
            <div key={item.key} className={styles.field}>
              <label className={styles.label} htmlFor={`studio-link-${item.key}`}>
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
                  setDraft((prev) => ({ ...prev, socialLinks: { ...prev.socialLinks, [item.key]: e.target.value } }))
                }
              />
            </div>
          ))}
        </div>
      </section>
    </>
  );

  const decorationsPanel = (
    <>
      {motionControls}
      <StudioGallery
        title="Avatar decorations"
        hint={`${AVATAR_DECORATION_OPTIONS.length - 1} animated frames`}
        items={AVATAR_DECORATION_OPTIONS}
        categories={AVATAR_DECORATION_CATEGORIES}
        pinned={["none"]}
        activeId={style.avatarDecoration}
        onSelect={(id) => tweak({ avatarDecoration: id })}
        size="md"
        renderPreview={(item) => (
          <span className={cx(styles.previewSurface, styles.previewCenter, styles.previewTall)} style={cardVars}>
            {avatarFor({ avatarDecoration: item.id }, 50)}
          </span>
        )}
      />
    </>
  );

  const effectsPanel = (
    <>
      <div className={styles.controlStrip}>
        <div className={styles.controlGroup}>
          <span className={styles.controlLabel}>
            <Sparkles size={13} aria-hidden="true" /> Density
          </span>
          <Segmented
            label="Effect density"
            value={style.effectDensity}
            onChange={(id) => updateStyle({ effectDensity: id })}
            options={EFFECT_DENSITY_OPTIONS.map((o, i) => ({ id: o.id, label: o.label, hint: o.description, icon: <SpeedIcon level={i + 1} /> }))}
          />
        </div>
        <div className={styles.controlGroup}>
          <span className={styles.controlLabel}>
            <Gauge size={13} aria-hidden="true" /> Motion
          </span>
          <Segmented
            label="Motion speed"
            value={style.motionSpeed}
            onChange={(id) => updateStyle({ motionSpeed: id })}
            options={MOTION_SPEED_OPTIONS.map((o, i) => ({ id: o.id, label: o.label, hint: o.description, icon: <SpeedIcon level={i + 1} /> }))}
          />
        </div>
      </div>
      <StudioGallery
        title="Card effects"
        hint={`${PROFILE_EFFECT_OPTIONS.length - 1} living overlays`}
        items={PROFILE_EFFECT_OPTIONS}
        categories={PROFILE_EFFECT_CATEGORIES}
        pinned={["none"]}
        activeId={style.profileEffect}
        onSelect={(id) => tweak({ profileEffect: id })}
        size="md"
        renderPreview={(item) => (
          <span className={cx(styles.previewSurface, styles.previewTall, profileCardSkinClass({ cardStyle: style.cardStyle, borderStyle: "none" }))} style={cardVars}>
            <ProfileEffectLayer effect={item.id} density={style.effectDensity === "lush" ? "balanced" : "subtle"} surface={darkSurface ? "dark" : "light"} accent={vars["--ps-accent"]} />
          </span>
        )}
      />
    </>
  );

  const bannerPanel = (
    <>
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Banner</h3>
          <span className={styles.sectionHint}>
            {BANNER_ANIMATED_OPTIONS.length} scenes · {BANNER_GRADIENT_PRESETS.length} gradients
          </span>
        </div>
        <div className={styles.bannerHero} style={cardVars}>
          <ProfileBanner bannerUrl={draft.bannerUrl} style={style} height={92} />
        </div>
        <Segmented
          label="Banner mode"
          value={style.bannerMode}
          onChange={(id) => tweak({ bannerMode: id })}
          options={BANNER_MODE_OPTIONS.map((o) => ({
            id: o.id,
            label: o.id === "image" ? "Image / GIF" : o.label,
            hint: o.description,
            icon: <span className={styles.modeDot} style={{ background: o.swatch }} aria-hidden="true" />,
          }))}
        />
      </section>

      {style.bannerMode === "animated" && (
        <>
          {motionControls}
          <StudioGallery
            title="Animated scenes"
            hint={`${BANNER_ANIMATED_OPTIONS.length} illustrated, living banners`}
            items={BANNER_ANIMATED_OPTIONS}
            categories={BANNER_ANIMATED_CATEGORIES}
            activeId={style.bannerAnimated}
            onSelect={(id) => tweak({ bannerAnimated: id })}
            size="wide"
            renderPreview={(item) => (
              <span className={styles.previewBanner}>
                <ProfileBanner style={previewWith({ bannerMode: "animated", bannerAnimated: item.id, bannerPattern: "none" })} height={64} density="subtle" />
              </span>
            )}
          />
        </>
      )}

      {style.bannerMode === "gradient" && (
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Gradient</h3>
            <span className={styles.sectionHint}>{BANNER_GRADIENT_PRESETS.length} presets or build your own</span>
          </div>
          <div className={styles.gradientGrid} role="group" aria-label="Gradient presets">
            {BANNER_GRADIENT_PRESETS.map((g) => {
              const active =
                sameHex(style.bannerGradient.from, g.gradient.from) &&
                sameHex(style.bannerGradient.to, g.gradient.to) &&
                sameHex(style.bannerGradient.via ?? null, g.gradient.via ?? null);
              return (
                <button
                  key={g.id}
                  type="button"
                  className={cx(styles.gradientChip, active && styles.gradientChipActive)}
                  aria-pressed={active}
                  aria-label={`Gradient ${g.label}`}
                  onClick={() => tweak({ bannerGradient: { ...g.gradient } })}
                >
                  <span className={styles.gradientSwatch} style={{ background: bannerGradientCss(g.gradient) }} />
                  <span className={styles.gradientLabel}>{g.label}</span>
                </button>
              );
            })}
          </div>
          <div className={styles.fieldGrid3}>
            <ColorField label="From" value={style.bannerGradient.from} fallback="#31245c" onChange={(hex) => tweak({ bannerGradient: { ...style.bannerGradient, from: hex } })} />
            <ColorField
              label="Midpoint"
              value={style.bannerGradient.via ?? null}
              fallback="#4c1d95"
              onChange={(hex) => tweak({ bannerGradient: { ...style.bannerGradient, via: hex } })}
              onClear={() =>
                tweak({ bannerGradient: { from: style.bannerGradient.from, to: style.bannerGradient.to, angle: style.bannerGradient.angle } })
              }
            />
            <ColorField label="To" value={style.bannerGradient.to} fallback="#18132d" onChange={(hex) => tweak({ bannerGradient: { ...style.bannerGradient, to: hex } })} />
          </div>
          <div className={styles.inlineControls}>
            <div className={styles.grow}>
              <RangeField
                id="studio-banner-angle"
                label="Angle"
                value={style.bannerGradient.angle}
                min={0}
                max={360}
                step={5}
                unit="°"
                onChange={(n) => tweak({ bannerGradient: { ...style.bannerGradient, angle: n } })}
              />
            </div>
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() =>
                tweak({ bannerGradient: { ...style.bannerGradient, from: style.bannerGradient.to, to: style.bannerGradient.from } })
              }
            >
              <ArrowLeftRight size={14} />
              Swap
            </button>
          </div>
        </section>
      )}

      {style.bannerMode === "image" && (
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Image banner</h3>
          <div className={styles.chipRow}>
            <button type="button" className={styles.btnGhost} onClick={() => bannerFileRef.current?.click()}>
              <Upload size={14} />
              Upload banner
            </button>
            {draft.bannerUrl && (
              <button type="button" className={styles.btnGhost} onClick={() => setDraft((prev) => ({ ...prev, bannerUrl: null }))}>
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
          <input
            id="studio-banner-url"
            type="url"
            aria-label="Banner HTTPS URL"
            className={styles.input}
            placeholder="…or paste https://example.com/banner.webp"
            value={draft.bannerUrl && !draft.bannerUrl.startsWith("data:") ? draft.bannerUrl : ""}
            onChange={(e) => setDraft((prev) => ({ ...prev, bannerUrl: e.target.value.trim() || null }))}
          />
          <span className={styles.label}>Focal point</span>
          <Segmented
            label="Banner focal point"
            value={style.bannerPosition}
            onChange={(id) => updateStyle({ bannerPosition: id })}
            options={BANNER_POSITION_OPTIONS.map((o) => ({ id: o.id, label: o.label }))}
          />
        </section>
      )}

      <StudioGallery
        title="Banner pattern"
        hint={`${BANNER_PATTERN_OPTIONS.length - 1} overlays`}
        items={BANNER_PATTERN_OPTIONS}
        categories={BANNER_PATTERN_CATEGORIES}
        pinned={["none"]}
        activeId={style.bannerPattern}
        onSelect={(id) => tweak({ bannerPattern: id })}
        size="sm"
        searchable={false}
        renderPreview={(item) => (
          <span className={styles.previewBanner}>
            <ProfileBanner
              bannerUrl={draft.bannerUrl}
              style={previewWith({ bannerPattern: item.id, bannerPatternOpacity: Math.max(style.bannerPatternOpacity, 40) })}
              height={52}
              density="subtle"
            />
          </span>
        )}
        footer={
          <div className={styles.inlineControls}>
            <div className={styles.grow}>
              <RangeField
                id="studio-pattern-opacity"
                label="Pattern strength"
                value={style.bannerPatternOpacity}
                min={8}
                max={80}
                unit="%"
                onChange={(n) => tweak({ bannerPatternOpacity: n })}
              />
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={style.bannerPatternMotion}
              className={cx(styles.toggle, style.bannerPatternMotion && styles.toggleOn)}
              onClick={() => tweak({ bannerPatternMotion: !style.bannerPatternMotion })}
            >
              <span className={styles.toggleKnob} aria-hidden="true" />
              Drift
            </button>
          </div>
        }
      />

      <StudioGallery
        title="Card background"
        hint={`${BACKGROUND_EFFECT_OPTIONS.length - 1} glows, textures & patterns`}
        items={BACKGROUND_EFFECT_OPTIONS}
        categories={BACKGROUND_EFFECT_CATEGORIES}
        pinned={["none"]}
        activeId={style.backgroundEffect}
        onSelect={(id) => tweak({ backgroundEffect: id })}
        size="md"
        renderPreview={(item) => (
          <span className={cx(styles.previewSurface, styles.previewTall, profileCardSkinClass({ cardStyle: style.cardStyle, borderStyle: "none" }))} style={cardVars}>
            <ProfileBackgroundLayer style={previewWith({ backgroundEffect: item.id, backgroundImageUrl: null })} />
            <span className={styles.fauxContent} aria-hidden="true">
              <span />
              <span />
            </span>
          </span>
        )}
      />

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Background image</h3>
          <span className={styles.sectionHint}>Sits behind the whole card</span>
        </div>
        <div className={styles.chipRow}>
          <button type="button" className={styles.btnGhost} onClick={() => bgFileRef.current?.click()}>
            <Upload size={14} />
            Upload image
          </button>
          {style.backgroundImageUrl && (
            <button type="button" className={styles.btnGhost} onClick={() => updateStyle({ backgroundImageUrl: null })}>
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
          value={style.backgroundImageUrl && !style.backgroundImageUrl.startsWith("data:") ? style.backgroundImageUrl : ""}
          onChange={(e) => updateStyle({ backgroundImageUrl: e.target.value.trim() || null })}
        />
        <div className={styles.fieldGrid2}>
          <RangeField id="studio-bg-blur" label="Blur" value={style.backgroundBlur} min={0} max={20} unit="px" onChange={(n) => updateStyle({ backgroundBlur: n })} />
          <RangeField id="studio-bg-dim" label="Dim" value={style.backgroundDim} min={30} max={85} unit="%" onChange={(n) => updateStyle({ backgroundDim: n })} />
        </div>
      </section>
    </>
  );

  const visiblePairs =
    paletteFamily === "all" ? PROFILE_TWO_TONE_PAIRS : PROFILE_TWO_TONE_PAIRS.filter((p) => p.family === paletteFamily);
  const accentSwatches = darkSurface ? ACCENT_SWATCHES_DARK : ACCENT_SWATCHES_LIGHT;
  const contrastGrade = contrast >= 7 ? "AAA" : contrast >= 4.5 ? "AA" : "Low";

  const cardPanel = (
    <>
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Palette</h3>
          <span className={styles.sectionHint}>{PROFILE_TWO_TONE_PAIRS.length} two-tone pairs</span>
        </div>
        <div className={styles.filterRow} role="group" aria-label="Palette families">
          {[{ id: "all", label: "All" }, ...PROFILE_PALETTE_FAMILIES].map((f) => (
            <button
              key={f.id}
              type="button"
              className={cx(styles.filterChip, paletteFamily === f.id && styles.filterChipActive)}
              aria-pressed={paletteFamily === f.id}
              onClick={() => setPaletteFamily(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className={styles.pairsGrid}>
          {visiblePairs.map((pair) => {
            const active = sameHex(style.primaryColor, pair.primary) && sameHex(style.secondaryColor, pair.secondary);
            return (
              <button
                key={pair.id}
                type="button"
                title={pair.label}
                aria-label={pair.label}
                aria-pressed={active}
                className={cx(styles.pairBtn, active && styles.pairBtnActive)}
                onClick={() => tweak({ primaryColor: pair.primary, secondaryColor: pair.secondary })}
              >
                <span
                  className={styles.pairSwatch}
                  aria-hidden="true"
                  style={
                    {
                      "--pair-a": pair.primary,
                      "--pair-b": pair.secondary,
                      "--pair-ink": isDarkColor(pair.primary) ? "rgba(255, 255, 255, 0.86)" : "rgba(15, 23, 42, 0.78)",
                    } as CSSProperties
                  }
                >
                  <span className={styles.pairAvatar} />
                  <span className={styles.pairLines}>
                    <span />
                    <span />
                  </span>
                  {active && (
                    <span className={styles.pairCheck}>
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className={styles.pairLabel}>{pair.label}</span>
              </button>
            );
          })}
        </div>
        <div className={styles.inlineControls}>
          <div className={cx(styles.fieldGrid2, styles.grow)}>
            <ColorField label="Primary card colour" value={style.primaryColor} fallback="#201b38" onChange={(hex) => tweak({ primaryColor: hex })} />
            <ColorField label="Secondary card colour" value={style.secondaryColor} fallback="#141122" onChange={(hex) => tweak({ secondaryColor: hex })} />
          </div>
          <button
            type="button"
            className={styles.btnGhost}
            onClick={() => tweak({ primaryColor: style.secondaryColor, secondaryColor: style.primaryColor })}
          >
            <ArrowLeftRight size={14} />
            Swap
          </button>
        </div>
        <div className={styles.contrastRow} style={cardVars}>
          <span className={styles.contrastSample}>Aa</span>
          <span className={styles.contrastCopy}>
            Text on this card reads at <strong>{contrast.toFixed(1)}:1</strong>
          </span>
          <span className={cx(styles.contrastBadge, contrastGrade === "Low" && styles.contrastLow)}>{contrastGrade}</span>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Accent</h3>
          <span className={styles.sectionHint}>Frames, glows, badges &amp; tag icons</span>
        </div>
        <SwatchRow
          label="Accent colour"
          swatches={accentSwatches}
          value={style.accentColor}
          onPick={(hex) => tweak({ accentColor: hex })}
          onAuto={() => tweak({ accentColor: null })}
        />
        <ColorField label="Custom accent" value={style.accentColor} fallback="#a78bfa" onChange={(hex) => tweak({ accentColor: hex })} onClear={() => tweak({ accentColor: null })} />
      </section>

      <StudioGallery
        title="Card material"
        hint={`${PROFILE_CARD_STYLE_OPTIONS.length} surfaces`}
        items={PROFILE_CARD_STYLE_OPTIONS}
        categories={PROFILE_CARD_STYLE_CATEGORIES}
        activeId={style.cardStyle}
        onSelect={(id) => tweak({ cardStyle: id })}
        size="md"
        searchable={false}
        renderPreview={(item) => (
          <span className={cx(styles.previewSurface, styles.previewTall, styles.previewBackdrop)}>
            <span className={cx(styles.materialCard, profileCardSkinClass({ cardStyle: item.id, borderStyle: "none" }))} style={cardVars}>
              <span className={styles.fauxContent} aria-hidden="true">
                <span />
                <span />
              </span>
            </span>
          </span>
        )}
      />

      <StudioGallery
        title="Card frame"
        hint={`${PROFILE_BORDER_STYLE_OPTIONS.length} borders`}
        items={PROFILE_BORDER_STYLE_OPTIONS}
        categories={PROFILE_BORDER_STYLE_CATEGORIES}
        activeId={style.borderStyle}
        onSelect={(id) => tweak({ borderStyle: id })}
        size="md"
        searchable={false}
        renderPreview={(item) => (
          <span className={cx(styles.previewSurface, styles.previewTall, styles.previewBackdrop)}>
            <span className={cx(styles.materialCard, profileCardSkinClass({ cardStyle: style.cardStyle, borderStyle: item.id }))} style={cardVars}>
              <span className={styles.fauxContent} aria-hidden="true">
                <span />
                <span />
              </span>
            </span>
          </span>
        )}
      />

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Shape &amp; surface</h3>
        </div>
        <span className={styles.label}>Corner radius</span>
        <Segmented
          label="Corner radius"
          value={style.cardRadius}
          onChange={(id) => tweak({ cardRadius: id })}
          options={CARD_RADIUS_OPTIONS.map((o, i) => ({
            id: o.id,
            label: o.label,
            hint: o.description,
            icon: <span className={styles.radiusGlyph} style={{ borderTopLeftRadius: [2, 5, 7, 10][i] }} aria-hidden="true" />,
          }))}
        />
        <RangeField id="studio-opacity" label="Surface opacity" value={style.surfaceOpacity} min={75} max={100} unit="%" onChange={(n) => updateStyle({ surfaceOpacity: n })} />
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Featured badges</h3>
          <span className={styles.sectionHint}>{style.featuredBadges.length} / 6 selected</span>
        </div>
        <div className={styles.chipRow}>
          {FEATURED_BADGE_CHOICES.map((badge) => {
            const active = style.featuredBadges.includes(badge.id);
            const disabled = !active && style.featuredBadges.length >= 6;
            return (
              <button
                key={badge.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                className={cx(styles.chipBtn, active && styles.chipBtnActive)}
                onClick={() => toggleBadge(badge.id)}
              >
                {active && <Check size={12} />}
                {badge.label}
              </button>
            );
          })}
        </div>
        <span className={styles.label}>Layout density</span>
        <Segmented
          label="Layout density"
          value={style.layoutDensity}
          onChange={(id) => updateStyle({ layoutDensity: id })}
          options={[
            { id: "spacious", label: "Spacious" },
            { id: "compact", label: "Compact" },
          ]}
        />
      </section>
    </>
  );

  const panels: Record<StudioTabId, React.ReactNode> = {
    presets: presetsPanel,
    identity: identityPanel,
    decorations: decorationsPanel,
    effects: effectsPanel,
    banner: bannerPanel,
    card: cardPanel,
  };

  return (
    <div className={styles.studioRoot} data-motion={previewMotion ? undefined : "off"}>
      <div className={styles.topBar}>
        <div className={styles.topTitleGroup}>
          <span className={styles.topMark} style={{ background: `linear-gradient(135deg, ${style.primaryColor}, ${vars["--ps-accent"]})` }} aria-hidden="true">
            <Palette size={15} />
          </span>
          <div className={styles.topTitleText}>
            <h2 className={styles.topTitle}>Profile Studio</h2>
            <span className={styles.topSub}>
              @{user.username} · <span className={styles.topLook}>{activePreset ? activePreset.label : "Custom look"}</span>
            </span>
          </div>
        </div>

        <div className={styles.topActions}>
          <div className={styles.historyGroup}>
            <button type="button" className={styles.iconAction} onClick={undo} disabled={past.length === 0} aria-label="Undo" title="Undo (⌘Z)">
              <Undo2 size={15} />
            </button>
            <button type="button" className={styles.iconAction} onClick={redo} disabled={future.length === 0} aria-label="Redo" title="Redo (⇧⌘Z)">
              <Redo2 size={15} />
            </button>
          </div>
          <button type="button" className={styles.btnGhost} onClick={handleRandomize} title="Build a harmonised random look" aria-label="Surprise me">
            <Shuffle size={14} />
            <span className={styles.btnLabel}>Surprise me</span>
          </button>
          <button type="button" className={styles.btnGhost} onClick={handleResetToDefaultStyle} title="Reset to the default Aloft look" aria-label="Reset">
            <RotateCcw size={14} />
            <span className={styles.btnLabel}>Reset</span>
          </button>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className={styles.paneSwitch} role="group" aria-label="Studio view">
        <button
          type="button"
          className={cx(styles.paneSwitchBtn, mobilePane === "edit" && styles.paneSwitchBtnActive)}
          aria-pressed={mobilePane === "edit"}
          onClick={() => setMobilePane("edit")}
        >
          Edit
        </button>
        <button
          type="button"
          className={cx(styles.paneSwitchBtn, mobilePane === "preview" && styles.paneSwitchBtnActive)}
          aria-pressed={mobilePane === "preview"}
          onClick={() => setMobilePane("preview")}
        >
          Preview
        </button>
      </div>

      <div className={styles.splitBody} data-pane={mobilePane}>
        <div className={styles.editorCol}>
          <div className={styles.tabBar} role="tablist" aria-label="Profile Studio sections">
            {STUDIO_TABS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`studio-tab-${id}`}
                  aria-selected={active}
                  aria-controls="studio-panel"
                  aria-label={label}
                  className={cx(styles.tabBtn, active && styles.tabBtnActive)}
                  onClick={() => setActiveTab(id)}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div
            ref={scrollRef}
            id="studio-panel"
            className={styles.editorScroll}
            role="tabpanel"
            aria-labelledby={`studio-tab-${activeTab}`}
          >
            {/* Keyed so each tab mounts fresh instead of reusing another tab's inputs and gallery state. */}
            <React.Fragment key={activeTab}>{panels[activeTab]}</React.Fragment>
          </div>

          {isDirty && (
            <div className={styles.unsavedBar} role="status" aria-live="polite">
              <div className={styles.unsavedCopy}>
                <span className={styles.unsavedDot} aria-hidden="true" />
                <span className={styles.unsavedText}>Unsaved changes</span>
                {error && (
                  <span className={styles.errorText} role="alert">
                    {error}
                  </span>
                )}
              </div>
              <div className={styles.unsavedActions}>
                <button type="button" className={styles.btnGhost} onClick={handleResetUnsaved} disabled={saving}>
                  Discard
                </button>
                <button type="button" className={styles.btnPrimary} onClick={() => void handleSave()} disabled={saving}>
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

        <div className={styles.previewCol}>
          <div className={styles.previewHeader}>
            <span className={styles.previewEyebrow}>
              <span className={styles.liveDot} aria-hidden="true" />
              Live preview
            </span>
            <button
              type="button"
              className={styles.btnGhostSm}
              onClick={() => setPreviewMotion((m) => !m)}
              aria-pressed={!previewMotion}
            >
              {previewMotion ? <Pause size={12} /> : <Play size={12} />}
              {previewMotion ? "Pause motion" : "Play motion"}
            </button>
          </div>
          <div className={styles.previewStage}>
            <div className={styles.previewStageInner}>{renderPreview(draft)}</div>
            <div className={styles.elsewhere}>
              <span className={styles.previewEyebrow}>Elsewhere in Sylf</span>
              <LazyMount className={styles.elsewhereGrid}>
                <ProfileMiniCard
                  style={style}
                  name={displayName}
                  username={user.username}
                  avatarUrl={draft.avatarUrl}
                  caption="Studying · Focus room"
                  variant="row"
                />
                <ProfileMiniCard
                  style={style}
                  name={displayName}
                  username={user.username}
                  avatarUrl={draft.avatarUrl}
                  bannerUrl={draft.bannerUrl}
                  caption={style.statusText || `@${user.username}`}
                />
              </LazyMount>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
