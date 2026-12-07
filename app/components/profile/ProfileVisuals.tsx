"use client";

import React, { memo, type CSSProperties } from "react";
import {
  Atom,
  BookOpen,
  Brain,
  Cat,
  Cloud,
  Clover,
  Code2,
  Coffee,
  Compass,
  Crown,
  Dumbbell,
  Feather,
  Flame,
  FlaskConical,
  Gamepad2,
  Gem,
  Ghost,
  Globe,
  GraduationCap,
  Headphones,
  Heart,
  Infinity as InfinityIcon,
  Leaf,
  Moon,
  Music,
  Palette,
  Pencil,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Sun,
  Swords,
  Target,
  Trophy,
  Zap,
} from "lucide-react";
import { UserAvatar } from "@/app/components/UserAvatar";
import { isDarkColor } from "@/lib/color-utils";
import {
  BANNER_ANIMATED_OPTIONS,
  type CustomTagIconId,
  type EffectDensity,
  type NameEffectId,
  type ProfileAvatarShape,
  type ProfileBorderStyle,
  type ProfileCardStyle,
  type ProfileStyleConfig,
  compileProfileStyleVars,
} from "@/lib/profile-style";
import { AvatarDecorationSvg } from "./visuals/AvatarDecorations";
import { AnimatedBannerScene, BannerPatternLayer } from "./visuals/BannerScenes";
import { ProfileEffectLayer } from "./visuals/ProfileEffects";
import { cx } from "./visuals/art";
import cards from "./visuals/Cards.module.css";
import styles from "./ProfileVisuals.module.css";

export { AvatarDecorationSvg } from "./visuals/AvatarDecorations";
export { AnimatedBannerScene, BannerPatternLayer, BANNER_SCENES } from "./visuals/BannerScenes";
export { ParticleField, ProfileEffectLayer, EFFECT_SPECS } from "./visuals/ProfileEffects";
export type { ProfileEffectLayerProps } from "./visuals/ProfileEffects";

export type VisualPresence =
  | "online"
  | "studying"
  | "idle"
  | "dnd"
  | "offline"
  | "invisible";

// ─── Avatar shapes ───────────────────────────────────────────────────────────

function flowerPolygon(): string {
  const pts: string[] = [];
  const steps = 96;
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const r = 0.455 + 0.045 * Math.cos(a * 8);
    pts.push(`${(50 + Math.cos(a) * r * 100).toFixed(2)}% ${(50 + Math.sin(a) * r * 100).toFixed(2)}%`);
  }
  return `polygon(${pts.join(", ")})`;
}

const SHAPE_STYLE: Record<ProfileAvatarShape, CSSProperties> = {
  circle: { borderRadius: 999 },
  squircle: { borderRadius: "32%" },
  rounded: { borderRadius: "18%" },
  hex: { clipPath: "polygon(50% 0%, 93.3% 25%, 93.3% 75%, 50% 100%, 6.7% 75%, 6.7% 25%)" },
  octagon: { clipPath: "polygon(29.3% 0%, 70.7% 0%, 100% 29.3%, 100% 70.7%, 70.7% 100%, 29.3% 100%, 0% 70.7%, 0% 29.3%)" },
  pentagon: { clipPath: "polygon(50% 0%, 100% 38.2%, 81% 100%, 19% 100%, 0% 38.2%)" },
  diamond: { clipPath: "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)" },
  shield: {
    clipPath:
      "polygon(0% 6%, 6% 0%, 94% 0%, 100% 6%, 100% 54%, 96% 68%, 86% 81%, 70% 92%, 50% 100%, 30% 92%, 14% 81%, 4% 68%, 0% 54%)",
  },
  flower: { clipPath: flowerPolygon() },
};

/** The CSS (border-radius or clip-path) that cuts an element to an avatar shape. */
export function avatarShapeStyle(shape: ProfileAvatarShape): CSSProperties {
  return SHAPE_STYLE[shape] ?? SHAPE_STYLE.circle;
}

// ─── DecoratedAvatar ─────────────────────────────────────────────────────────

export interface DecoratedAvatarProps {
  avatarUrl?: string | null;
  name?: string | null;
  username?: string | null;
  size: number;
  style: ProfileStyleConfig;
  presence?: VisualPresence;
  compact?: boolean;
  /** Draws a backing plate in the card colour, cut to the avatar shape. */
  plate?: boolean;
  plateWidth?: number;
  fallbackClassName?: string;
  className?: string;
}

const PRESENCE_CLASS: Partial<Record<VisualPresence, string>> = {
  online: styles.presenceOnline,
  studying: styles.presenceStudying,
  idle: styles.presenceIdle,
  dnd: styles.presenceDnd,
  invisible: styles.presenceInvisible,
};

export const DecoratedAvatar = memo(function DecoratedAvatar({
  avatarUrl,
  name,
  username,
  size,
  style,
  presence = "offline",
  compact = false,
  plate = false,
  plateWidth,
  fallbackClassName,
  className,
}: DecoratedAvatarProps) {
  const shape = avatarShapeStyle(style.avatarShape);
  const presenceClass = PRESENCE_CLASS[presence] ?? null;
  const dotSize = Math.max(9, Math.min(16, Math.round(size * 0.24)));
  const ring = plateWidth ?? Math.max(2, Math.round(size * 0.055));

  return (
    <span
      className={cx(styles.avatarRoot, className)}
      style={{ width: `${size}px`, height: `${size}px` }}
      data-avatar-shape={style.avatarShape}
    >
      {plate && (
        <span
          aria-hidden="true"
          className={styles.avatarPlate}
          style={{ ...shape, inset: `-${ring}px` }}
        />
      )}
      <span
        className={styles.avatarMask}
        style={{ ...shape, fontSize: `${Math.max(11, Math.round(size * 0.4))}px` }}
      >
        <UserAvatar
          src={avatarUrl}
          name={name}
          username={username}
          size={size}
          shape={style.avatarShape === "circle" ? "circle" : "rounded"}
          fallbackClassName={fallbackClassName ?? styles.avatarFallback}
          className="border-0 shadow-none"
        />
      </span>

      <AvatarDecorationSvg decoration={style.avatarDecoration} compact={compact || size < 44} />

      {presenceClass && (
        <span
          aria-label={presence}
          className={cx(styles.presenceBadge, presenceClass)}
          style={{ width: `${dotSize}px`, height: `${dotSize}px` }}
        />
      )}
    </span>
  );
});

// ─── Card skin (material + frame) ────────────────────────────────────────────

const MATERIAL_CLASS: Record<ProfileCardStyle, string> = {
  solid: cards.mSolid,
  gradient: cards.mGradient,
  velvet: cards.mVelvet,
  midnight: cards.mMidnight,
  glass: cards.mGlass,
  frosted: cards.mFrosted,
  "aurora-glass": cards.mAuroraGlass,
  holographic: cards.mHolographic,
  opal: cards.mOpal,
  satin: cards.mSatin,
  "brushed-metal": cards.mBrushedMetal,
  carbon: cards.mCarbon,
  paper: cards.mPaper,
  "ink-wash": cards.mInkWash,
};

const FRAME_CLASS: Record<ProfileBorderStyle, string> = {
  none: "",
  subtle: cards.bSubtle,
  stitched: cards.bStitched,
  double: cards.bDouble,
  glow: cards.bGlow,
  neon: cards.bNeon,
  pulse: cards.bPulse,
  gradient: cx(cards.ring, cards.bGradient),
  "dual-tone": cx(cards.ring, cards.bDualTone),
  prismatic: cx(cards.ring, cards.bPrismatic),
  spectrum: cx(cards.ring, cards.bSpectrum),
  gilded: cx(cards.ring, cards.bGilded),
  chrome: cx(cards.ring, cards.bChrome),
  ornate: cards.bOrnate,
  ember: cx(cards.ring, cards.bEmber),
  frost: cards.bFrost,
  pixel: cards.bPixel,
};

/** Class list that paints a card's material and frame from its profile style. */
export function profileCardSkinClass(style: Pick<ProfileStyleConfig, "cardStyle" | "borderStyle">): string {
  return cx(cards.skin, MATERIAL_CLASS[style.cardStyle] ?? cards.mSolid, FRAME_CLASS[style.borderStyle]);
}

export function profileCardMaterialClass(cardStyle: ProfileCardStyle): string {
  return cx(cards.skin, MATERIAL_CLASS[cardStyle] ?? cards.mSolid);
}

export function profileCardFrameClass(borderStyle: ProfileBorderStyle): string {
  return cx(cards.skin, FRAME_CLASS[borderStyle]);
}

// ─── ProfileBanner ───────────────────────────────────────────────────────────

export interface ProfileBannerProps {
  bannerUrl?: string | null;
  style: ProfileStyleConfig;
  height?: number;
  density?: EffectDensity;
  className?: string;
}

const LIGHT_BANNERS = new Set<string>(
  BANNER_ANIMATED_OPTIONS.filter((o) => "light" in o && o.light).map((o) => o.id)
);

/** Whether the banner behind a pattern is light, so the pattern ink flips dark. */
/** Whether a profile's card colour is light or dark, for surface-aware visuals. */
export function profileSurfaceTone(style: Pick<ProfileStyleConfig, "primaryColor">): "light" | "dark" {
  return isDarkColor(style.primaryColor) ? "dark" : "light";
}

export function isLightBanner(style: ProfileStyleConfig, hasImage: boolean): boolean {
  if (style.bannerMode === "animated") return LIGHT_BANNERS.has(style.bannerAnimated);
  if (style.bannerMode === "image" && hasImage) return false;
  const g = style.bannerGradient;
  const stops = [g.from, g.via ?? g.from, g.to];
  const light = stops.filter((hex) => !isDarkColor(hex)).length;
  return light >= 2;
}

export const ProfileBanner = memo(function ProfileBanner({
  bannerUrl,
  style,
  height = 96,
  density,
  className,
}: ProfileBannerProps) {
  const showImage = style.bannerMode === "image" && Boolean(bannerUrl);
  const showAnimated = style.bannerMode === "animated";
  const grad = style.bannerGradient.via
    ? `linear-gradient(${style.bannerGradient.angle}deg, ${style.bannerGradient.from}, ${style.bannerGradient.via}, ${style.bannerGradient.to})`
    : `linear-gradient(${style.bannerGradient.angle}deg, ${style.bannerGradient.from}, ${style.bannerGradient.to})`;
  const sceneDensity: EffectDensity = density ?? (height < 90 ? "subtle" : "balanced");

  return (
    <div
      className={cx(styles.bannerRoot, className)}
      style={{ height: `${height}px`, background: grad }}
      data-banner-mode={style.bannerMode}
    >
      {showImage && bannerUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={bannerUrl}
          alt=""
          className={styles.bannerImg}
          style={{ objectPosition: style.bannerPosition }}
        />
      )}

      {showAnimated && <AnimatedBannerScene id={style.bannerAnimated} density={sceneDensity} />}

      <BannerPatternLayer
        pattern={style.bannerPattern}
        light={isLightBanner(style, showImage)}
        motion={style.bannerPatternMotion}
      />
    </div>
  );
});

// ─── ProfileBackgroundLayer ──────────────────────────────────────────────────

export interface ProfileBackgroundLayerProps {
  style: ProfileStyleConfig;
  className?: string;
}

const BG_EFFECT_CLASS: Record<ProfileStyleConfig["backgroundEffect"], string> = {
  none: "",
  "mesh-glow": styles.bgMeshGlow,
  "radial-spotlight": styles.bgSpotlight,
  "edge-glow": styles.bgEdgeGlow,
  "light-leak": styles.bgLightLeak,
  "aurora-veil": styles.bgAuroraVeil,
  "nebula-cloud": styles.bgNebula,
  "prism-veil": styles.bgPrismVeil,
  bokeh: styles.bgBokeh,
  vignette: styles.bgVignette,
  "grain-silk": styles.bgGrainSilk,
  "paper-fibre": styles.bgPaperFibre,
  "holo-sheen": styles.bgHoloSheen,
  "crosshatch-fade": styles.bgCrosshatch,
  starlight: styles.bgStarlight,
  "constellation-map": styles.bgConstellation,
  "grid-fade": styles.bgGridFade,
  "dot-fade": styles.bgDotFade,
  "wave-lines": styles.bgWaveLines,
  "ripple-rings": styles.bgRippleRings,
  "orbit-rings": styles.bgOrbitRings,
  sunburst: styles.bgSunburst,
  twilight: styles.bgTwilight,
  halo: styles.bgHalo,
  candlelight: styles.bgCandlelight,
  "lava-lamp": styles.bgLavaLamp,
  "god-rays": styles.bgGodRays,
  watercolour: styles.bgWatercolour,
  linen: styles.bgLinen,
  "brushed-metal": styles.bgBrushedMetal,
  topographic: styles.bgTopographic,
  pinstripe: styles.bgPinstripe,
  honeycomb: styles.bgHoneycomb,
  rainfall: styles.bgRainfall,
  scanlines: styles.bgScanlines,
  confetti: styles.bgConfetti,
};

export const ProfileBackgroundLayer = memo(function ProfileBackgroundLayer({
  style,
  className,
}: ProfileBackgroundLayerProps) {
  const effectCls = BG_EFFECT_CLASS[style.backgroundEffect];
  if (!style.backgroundImageUrl && !effectCls) return null;

  return (
    <div aria-hidden="true" className={cx(styles.bgLayer, className)} data-background-effect={style.backgroundEffect}>
      {style.backgroundImageUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={style.backgroundImageUrl} alt="" className={styles.bgImg} />
          <div className={styles.bgScrim} />
        </>
      )}
      {effectCls && <div className={cx(styles.bgFill, effectCls)} />}
    </div>
  );
});

// ─── StyledDisplayName ───────────────────────────────────────────────────────

export interface StyledDisplayNameProps {
  name: string;
  style: ProfileStyleConfig;
  className?: string;
  tagSize?: "sm" | "md";
}

const TAG_ICONS: Record<CustomTagIconId, React.ComponentType<{ size?: number }>> = {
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
  brain: Brain,
  pencil: Pencil,
  music: Music,
  gamepad: Gamepad2,
  leaf: Leaf,
  rocket: Rocket,
  crown: Crown,
  feather: Feather,
  globe: Globe,
  palette: Palette,
  atom: Atom,
  flask: FlaskConical,
  cap: GraduationCap,
  target: Target,
  sun: Sun,
  cloud: Cloud,
  cat: Cat,
  ghost: Ghost,
  gem: Gem,
  shield: Shield,
  swords: Swords,
  dumbbell: Dumbbell,
  clover: Clover,
  infinity: InfinityIcon,
};

export function CustomTagIcon({ icon, size }: { icon: CustomTagIconId; size: number }) {
  const Icon = TAG_ICONS[icon] ?? Sparkles;
  return <Icon size={size} />;
}

const NAME_EFFECT_CLASS: Record<NameEffectId, string> = {
  solid: styles.nameSolid,
  gradient: styles.nameGradient,
  shimmer: styles.nameShimmer,
  "neon-glow": styles.nameNeon,
  "pulse-glow": styles.namePulseGlow,
  outline: styles.nameOutline,
  rainbow: styles.nameRainbow,
  holographic: styles.nameHolo,
  aurora: styles.nameAurora,
  galaxy: styles.nameGalaxy,
  candy: styles.nameCandy,
  chrome: styles.nameChrome,
  "gold-foil": styles.nameGold,
  ember: styles.nameEmber,
  inferno: styles.nameInferno,
  frost: styles.nameFrost,
  "ocean-flow": styles.nameOcean,
  toxic: styles.nameToxic,
  sakura: styles.nameSakura,
  sunset: styles.nameSunset,
  vaporwave: styles.nameVapor,
  glitch: styles.nameGlitch,
  "retro-3d": styles.nameRetro,
  "split-ink": styles.nameSplit,
  tide: styles.nameTide,
  spotlight: styles.nameSpotlight,
  heartbeat: styles.nameHeartbeat,
  lifted: styles.nameLifted,
  letterpress: styles.nameLetterpress,
  arcade: styles.nameArcade,
  prism: styles.namePrism,
  opal: styles.nameOpal,
  nebula: styles.nameNebula,
  "rose-gold": styles.nameRoseGold,
  platinum: styles.namePlatinum,
  bronze: styles.nameBronze,
  magma: styles.nameMagma,
  electric: styles.nameElectric,
  verdant: styles.nameVerdant,
  moonlight: styles.nameMoonlight,
  synthwave: styles.nameSynthwave,
  y2k: styles.nameY2k,
};

export const StyledDisplayName = memo(function StyledDisplayName({
  name,
  style,
  className,
  tagSize = "sm",
}: StyledDisplayNameProps) {
  const effectCls = NAME_EFFECT_CLASS[style.nameEffect] ?? styles.nameSolid;

  return (
    <span className={cx(styles.displayNameWrap, className)}>
      <span
        className={cx(styles.displayNameText, effectCls)}
        data-text={name}
        data-name-effect={style.nameEffect}
        data-surface={profileSurfaceTone(style)}
      >
        {name}
      </span>
      {style.customTag && (
        <span className={cx(styles.customTagPill, tagSize === "md" && styles.customTagMd)}>
          <CustomTagIcon icon={style.customTag.icon} size={tagSize === "md" ? 12 : 10} />
          <span>{style.customTag.text}</span>
        </span>
      )}
    </span>
  );
});

// ─── StatusThoughtBubble ─────────────────────────────────────────────────────

export interface StatusThoughtBubbleProps {
  emoji?: string;
  text?: string;
  compact?: boolean;
  className?: string;
}

export const StatusThoughtBubble = memo(function StatusThoughtBubble({
  emoji,
  text,
  compact = false,
  className,
}: StatusThoughtBubbleProps) {
  const cleanEmoji = emoji?.trim() ?? "";
  const cleanText = text?.trim() ?? "";
  if (!cleanEmoji && !cleanText) return null;

  return (
    <div className={cx(styles.thoughtWrap, className)}>
      <span className={cx(styles.thoughtBubble, compact && styles.thoughtCompact)}>
        {cleanEmoji && <span aria-hidden="true">{cleanEmoji}</span>}
        {cleanText && <span className={styles.thoughtText}>{cleanText}</span>}
      </span>
      <span aria-hidden="true" className={styles.thoughtDotLarge} />
      <span aria-hidden="true" className={styles.thoughtDotSmall} />
    </div>
  );
});

// ─── ProfileMiniCard ─────────────────────────────────────────────────────────
// A small, fully styled profile card used for preset previews and the
// "elsewhere in Sylf" strip. It runs the same engines as the real card.

export interface ProfileMiniCardProps {
  style: ProfileStyleConfig;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  caption?: string;
  variant?: "tile" | "row";
  className?: string;
}

export const ProfileMiniCard = memo(function ProfileMiniCard({
  style,
  name,
  username,
  avatarUrl,
  bannerUrl,
  caption,
  variant = "tile",
  className,
}: ProfileMiniCardProps) {
  const vars = compileProfileStyleVars(style);
  const isRow = variant === "row";
  return (
    <div
      className={cx(styles.miniCard, isRow && styles.miniRow, profileCardSkinClass(style), className)}
      style={vars as CSSProperties}
    >
      <ProfileBackgroundLayer style={style} />
      <ProfileEffectLayer effect={style.profileEffect} density="subtle" surface={profileSurfaceTone(style)} accent={style.accentColor ?? style.nameColor} />
      {!isRow && (
        <div className={styles.miniBanner}>
          <ProfileBanner bannerUrl={bannerUrl} style={style} height={46} density="subtle" />
        </div>
      )}
      <div className={styles.miniBody}>
        <DecoratedAvatar
          avatarUrl={avatarUrl}
          name={name}
          username={username}
          size={isRow ? 34 : 38}
          style={style}
          presence="online"
          plate={!isRow}
          compact
        />
        <div className={styles.miniText}>
          <StyledDisplayName name={name} style={{ ...style, customTag: null }} className={styles.miniName} />
          {caption && <span className={styles.miniCaption}>{caption}</span>}
        </div>
      </div>
    </div>
  );
});
