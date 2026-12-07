"use client";

import React, { memo, useId } from "react";
import {
  BookOpen,
  Code2,
  Coffee,
  Compass,
  Flame,
  Headphones,
  Heart,
  Moon,
  Sparkles,
  Star,
  Trophy,
  Zap,
} from "lucide-react";
import { UserAvatar } from "@/app/components/UserAvatar";
import type {
  AvatarDecorationId,
  BannerAnimatedId,
  BannerPatternId,
  CustomTagIconId,
  ProfileEffectId,
  ProfileStyleConfig,
} from "@/lib/profile-style";
import styles from "./ProfileVisuals.module.css";

export type VisualPresence =
  | "online"
  | "studying"
  | "idle"
  | "dnd"
  | "offline"
  | "invisible";

// ─── DecoratedAvatar ─────────────────────────────────────────────────────────

export interface DecoratedAvatarProps {
  avatarUrl?: string | null;
  name?: string | null;
  username?: string | null;
  size: number;
  style: ProfileStyleConfig;
  presence?: VisualPresence;
  compact?: boolean;
  fallbackClassName?: string;
  className?: string;
}

function AvatarDecorationSvg({
  decoration,
  compact,
}: {
  decoration: AvatarDecorationId;
  compact: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  if (decoration === "none") return null;

  const sw = compact ? 3 : 2;

  switch (decoration) {
    case "sakura-petals":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <circle cx="50" cy="50" r="39" fill="none" stroke="#f472b6" strokeOpacity="0.65" strokeWidth={sw} />
          <g className={styles.decSpinSlow}>
            <ellipse cx="20" cy="24" rx="5" ry="3" fill="#fbcfe8" transform="rotate(-25 20 24)" />
            <ellipse cx="82" cy="28" rx="4.5" ry="2.8" fill="#f472b6" transform="rotate(35 82 28)" />
            {!compact && (
              <>
                <ellipse cx="78" cy="78" rx="5" ry="3" fill="#fbcfe8" transform="rotate(-15 78 78)" />
                <ellipse cx="22" cy="76" rx="4" ry="2.5" fill="#f9a8d4" transform="rotate(42 22 76)" />
              </>
            )}
          </g>
        </svg>
      );

    case "solar-flare":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <defs>
            <linearGradient id={`sol-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
          </defs>
          <g className={styles.decSpinSlow}>
            <circle cx="50" cy="50" r="39" fill="none" stroke={`url(#sol-${uid})`} strokeWidth={sw + 0.8} />
            <path
              d="M50 5 L53 13 L47 13 Z M50 95 L53 87 L47 87 Z M5 50 L13 47 L13 53 Z M95 50 L87 47 L87 53 Z"
              fill="#fde047"
            />
          </g>
        </svg>
      );

    case "aurora-ring":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <defs>
            <linearGradient id={`aur-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#35e2b5" />
              <stop offset="50%" stopColor="#40bafb" />
              <stop offset="100%" stopColor="#7f68ec" />
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="39"
            fill="none"
            stroke={`url(#aur-${uid})`}
            strokeWidth={sw + 1}
            className={styles.decSpinSlow}
            strokeDasharray={compact ? "36 10" : "44 8 14 8"}
            strokeLinecap="round"
          />
        </svg>
      );

    case "cat-ears":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <circle cx="50" cy="50" r="37" fill="none" stroke="#e653ae" strokeWidth={sw} />
          <path d="M18 32 L21 10 L39 21 Z" fill="#2e1a36" stroke="#e653ae" strokeWidth={sw} strokeLinejoin="round" />
          <path d="M82 32 L79 10 L61 21 Z" fill="#2e1a36" stroke="#e653ae" strokeWidth={sw} strokeLinejoin="round" />
          {!compact && (
            <>
              <path d="M22 27 L24 15 L34 22 Z" fill="#f9a8d4" />
              <path d="M78 27 L76 15 L66 22 Z" fill="#f9a8d4" />
            </>
          )}
        </svg>
      );

    case "cyber-hud":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <g className={styles.decSpinSlow}>
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="#22d3ee"
              strokeWidth={sw}
              strokeDasharray="18 8 6 8"
            />
          </g>
          <path
            d="M12 22 L12 12 L22 12 M78 12 L88 12 L88 22 M12 78 L12 88 L22 88 M78 88 L88 88 L88 78"
            fill="none"
            stroke="#40bafb"
            strokeWidth={sw}
            strokeLinecap="round"
          />
        </svg>
      );

    case "angel-halo":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <ellipse
            cx="50"
            cy="12"
            rx="22"
            ry="5.5"
            fill="none"
            stroke="#fef08a"
            strokeWidth={sw + 0.8}
            className={styles.decFloat}
          />
          {!compact && (
            <ellipse
              cx="50"
              cy="12"
              rx="22"
              ry="5.5"
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.6"
              strokeWidth="1"
              className={styles.decFloat}
            />
          )}
        </svg>
      );

    case "void-flame":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <circle cx="50" cy="50" r="39" fill="none" stroke="#7c3aed" strokeWidth={sw + 0.5} className={styles.decPulse} />
          <g className={styles.decFloat}>
            <path d="M50 4 C54 11, 59 13, 55 20 C51 17, 48 16, 46 20 C43 14, 46 9, 50 4 Z" fill="#c084fc" />
            {!compact && (
              <>
                <path d="M16 36 C12 31, 14 24, 19 23 C19 28, 22 30, 22 35 Z" fill="#9333ea" />
                <path d="M84 36 C88 31, 86 24, 81 23 C81 28, 78 30, 78 35 Z" fill="#9333ea" />
              </>
            )}
          </g>
        </svg>
      );

    case "starlight-crown":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <g className={styles.decFloat}>
            <path
              d="M27 22 L34 9 L44 18 L50 5 L56 18 L66 9 L73 22 Z"
              fill="#facc15"
              stroke="#fef9c3"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            {!compact && <circle cx="50" cy="50" r="39" fill="none" stroke="#fde047" strokeOpacity="0.45" strokeWidth="1.5" />}
          </g>
        </svg>
      );

    case "crystal-prism":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <circle cx="50" cy="50" r="39" fill="none" stroke="#60a5fa" strokeWidth={sw} strokeOpacity="0.7" />
          <g className={styles.decPulse}>
            <polygon points="50,3 56,12 50,18 44,12" fill="#e0f2fe" stroke="#60a5fa" strokeWidth="1.2" />
            <polygon points="97,50 88,56 82,50 88,44" fill="#bae6fd" stroke="#60a5fa" strokeWidth="1.2" />
            <polygon points="50,97 44,88 50,82 56,88" fill="#e0f2fe" stroke="#60a5fa" strokeWidth="1.2" />
            <polygon points="3,50 12,44 18,50 12,56" fill="#bae6fd" stroke="#60a5fa" strokeWidth="1.2" />
          </g>
        </svg>
      );

    case "lightning-arc":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <circle cx="50" cy="50" r="38" fill="none" stroke="#38bdf8" strokeWidth={sw} strokeOpacity="0.7" />
          <g className={styles.decPulse}>
            <polyline points="20,18 28,12 24,24 33,19" fill="none" stroke="#facc15" strokeWidth={sw + 0.4} strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="80,82 72,88 76,76 67,81" fill="none" stroke="#38bdf8" strokeWidth={sw + 0.4} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>
      );

    case "leaf-sylph":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <circle cx="50" cy="50" r="38" fill="none" stroke="#4def77" strokeOpacity="0.6" strokeWidth={sw} />
          <g className={styles.decFloat}>
            <path d="M16 32 C14 20, 22 14, 30 18 C27 27, 22 31, 16 32 Z" fill="#4def77" />
            <path d="M84 68 C86 80, 78 86, 70 82 C73 73, 78 69, 84 68 Z" fill="#a7f3d0" />
            <circle cx="77" cy="23" r="3" fill="#4def77" />
          </g>
        </svg>
      );

    case "orbit-spark":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <ellipse
            cx="50"
            cy="50"
            rx="44"
            ry="20"
            fill="none"
            stroke="#a78bfa"
            strokeOpacity="0.7"
            strokeWidth={sw}
            transform="rotate(-24 50 50)"
          />
          <g className={styles.decSpinSlow}>
            <circle cx="84" cy="34" r="4" fill="#f472b6" />
            {!compact && <circle cx="16" cy="66" r="2.8" fill="#c4b5fd" />}
          </g>
        </svg>
      );

    case "glitch-frame":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <g className={styles.decGlitch}>
            <circle cx="48.5" cy="50" r="39" fill="none" stroke="#22d3ee" strokeWidth={sw} strokeDasharray="24 10" />
            <circle cx="51.5" cy="50" r="39" fill="none" stroke="#f0547b" strokeWidth={sw} strokeDasharray="18 14" />
          </g>
        </svg>
      );

    case "bubble-pearl":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <circle cx="50" cy="50" r="39" fill="none" stroke="#93c5fd" strokeOpacity="0.5" strokeWidth="1.6" />
          <g className={styles.decFloat}>
            <circle cx="20" cy="26" r="6" fill="rgba(245, 208, 254, 0.35)" stroke="#f5d0fe" strokeWidth="1.5" />
            <circle cx="82" cy="70" r="5" fill="rgba(147, 197, 253, 0.35)" stroke="#93c5fd" strokeWidth="1.5" />
            {!compact && <circle cx="77" cy="21" r="3.5" fill="rgba(224, 242, 254, 0.5)" stroke="#ffffff" strokeWidth="1.2" />}
          </g>
        </svg>
      );

    case "frost-crystal":
      return (
        <svg viewBox="0 0 100 100" className={styles.decorationLayer} aria-hidden="true">
          <circle cx="50" cy="50" r="39" fill="none" stroke="#bae6fd" strokeWidth={sw} />
          <g className={styles.decSpinSlow}>
            <path d="M50 5 L50 17 M45 11 L55 11 M50 83 L50 95 M45 89 L55 89" stroke="#e0f2fe" strokeWidth={sw} strokeLinecap="round" />
            {!compact && <path d="M5 50 L17 50 M11 45 L11 55 M83 50 L95 50 M89 45 L89 55" stroke="#bae6fd" strokeWidth={sw} strokeLinecap="round" />}
          </g>
        </svg>
      );
  }
}

export const DecoratedAvatar = memo(function DecoratedAvatar({
  avatarUrl,
  name,
  username,
  size,
  style,
  presence = "offline",
  compact = false,
  fallbackClassName,
  className,
}: DecoratedAvatarProps) {
  const shapeClass =
    style.avatarShape === "hex"
      ? styles.shapeHex
      : style.avatarShape === "squircle"
        ? styles.shapeSquircle
        : styles.shapeCircle;

  const presenceClass =
    presence === "online"
      ? styles.presenceOnline
      : presence === "studying"
        ? styles.presenceStudying
        : presence === "idle"
          ? styles.presenceIdle
          : presence === "dnd"
            ? styles.presenceDnd
            : presence === "invisible"
              ? styles.presenceInvisible
              : null;

  const dotSize = Math.max(9, Math.min(16, Math.round(size * 0.24)));

  return (
    <span
      className={`${styles.avatarRoot} ${className ?? ""}`}
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      <span
        className={`${styles.avatarMask} ${shapeClass}`}
        style={{ fontSize: `${Math.max(11, Math.round(size * 0.4))}px` }}
      >
        <UserAvatar
          src={avatarUrl}
          name={name}
          username={username}
          size={size}
          shape={style.avatarShape === "circle" ? "circle" : "rounded"}
          fallbackClassName={fallbackClassName}
          className="border-0 shadow-none"
        />
      </span>

      <AvatarDecorationSvg
        decoration={style.avatarDecoration}
        compact={compact || size < 44}
      />

      {presenceClass && (
        <span
          aria-label={presence}
          className={`${styles.presenceBadge} ${presenceClass}`}
          style={{ width: `${dotSize}px`, height: `${dotSize}px` }}
        />
      )}
    </span>
  );
});

// ─── ProfileBanner ───────────────────────────────────────────────────────────

export interface ProfileBannerProps {
  bannerUrl?: string | null;
  style: ProfileStyleConfig;
  height?: number;
  className?: string;
}

const ANIMATED_BANNER_CLASS: Record<BannerAnimatedId, string> = {
  "aurora-waves": styles.bannerAurora,
  "starfield-drift": styles.bannerStarfield,
  "liquid-silk": styles.bannerSilk,
  "sunset-shimmer": styles.bannerSunset,
  "cyber-grid": styles.bannerCyber,
  "ember-flow": styles.bannerEmber,
  "sakura-breeze": styles.bannerSakura,
  "prism-mesh": styles.bannerPrism,
  "ocean-caustics": styles.bannerOcean,
  "void-nebula": styles.bannerVoid,
};

function BannerPatternSvg({ pattern }: { pattern: BannerPatternId }) {
  const uid = useId().replace(/:/g, "");
  if (pattern === "none") return null;

  if (pattern === "dots") return <div className={`${styles.bannerPattern} ${styles.patternDots}`} />;
  if (pattern === "grid") return <div className={`${styles.bannerPattern} ${styles.patternGrid}`} />;
  if (pattern === "diagonal") return <div className={`${styles.bannerPattern} ${styles.patternDiagonal}`} />;
  if (pattern === "stars") return <div className={`${styles.bannerPattern} ${styles.patternStars}`} />;

  if (pattern === "hex") {
    return (
      <svg className={styles.bannerPattern} width="100%" height="100%" aria-hidden="true">
        <defs>
          <pattern id={`hex-${uid}`} width="24" height="21" patternUnits="userSpaceOnUse">
            <polygon
              points="12,1 23,6 23,15 12,20 1,15 1,6"
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#hex-${uid})`} />
      </svg>
    );
  }

  if (pattern === "topo") {
    return (
      <svg className={styles.bannerPattern} width="100%" height="100%" aria-hidden="true">
        <defs>
          <pattern id={`topo-${uid}`} width="48" height="48" patternUnits="userSpaceOnUse">
            <circle cx="24" cy="24" r="10" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
            <circle cx="24" cy="24" r="19" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#topo-${uid})`} />
      </svg>
    );
  }

  return (
    <svg className={styles.bannerPattern} width="100%" height="100%" aria-hidden="true">
      <defs>
        <pattern id={`wave-${uid}`} width="40" height="16" patternUnits="userSpaceOnUse">
          <path d="M0 8 Q10 2 20 8 T40 8" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1.2" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#wave-${uid})`} />
    </svg>
  );
}

export const ProfileBanner = memo(function ProfileBanner({
  bannerUrl,
  style,
  height = 96,
  className,
}: ProfileBannerProps) {
  const showImage = style.bannerMode === "image" && Boolean(bannerUrl);
  const showAnimated = style.bannerMode === "animated";
  const grad = style.bannerGradient.via
    ? `linear-gradient(${style.bannerGradient.angle}deg, ${style.bannerGradient.from}, ${style.bannerGradient.via}, ${style.bannerGradient.to})`
    : `linear-gradient(${style.bannerGradient.angle}deg, ${style.bannerGradient.from}, ${style.bannerGradient.to})`;

  return (
    <div
      className={`${styles.bannerRoot} ${className ?? ""}`}
      style={{ height: `${height}px`, background: grad }}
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

      {showAnimated && (
        <div
          aria-hidden="true"
          className={`${styles.bannerAnimatedLayer} ${ANIMATED_BANNER_CLASS[style.bannerAnimated]}`}
        />
      )}

      <BannerPatternSvg pattern={style.bannerPattern} />
    </div>
  );
});

// ─── ProfileEffectLayer ──────────────────────────────────────────────────────

export interface ProfileEffectLayerProps {
  effect: ProfileEffectId;
  className?: string;
}

const PARTICLE_SLOTS = [
  { left: "8%", delay: "0s", dur: "4.6s", color: "#f472b6" },
  { left: "18%", delay: "1.1s", dur: "5.2s", color: "#facc15" },
  { left: "29%", delay: "0.4s", dur: "4.2s", color: "#40bafb" },
  { left: "41%", delay: "1.8s", dur: "5.6s", color: "#4def77" },
  { left: "54%", delay: "0.7s", dur: "4.9s", color: "#a78bfa" },
  { left: "66%", delay: "2.1s", dur: "4.4s", color: "#f0547b" },
  { left: "78%", delay: "0.9s", dur: "5.4s", color: "#35e2b5" },
  { left: "90%", delay: "1.5s", dur: "4.8s", color: "#fde047" },
] as const;

const STAR_POSITIONS = [
  { left: "14%", top: "18%", delay: "0s", dur: "2.6s" },
  { left: "34%", top: "42%", delay: "0.8s", dur: "3.1s" },
  { left: "58%", top: "24%", delay: "1.4s", dur: "2.4s" },
  { left: "76%", top: "62%", delay: "0.3s", dur: "3.4s" },
  { left: "22%", top: "74%", delay: "1.9s", dur: "2.9s" },
  { left: "84%", top: "30%", delay: "1.1s", dur: "2.7s" },
] as const;

export const ProfileEffectLayer = memo(function ProfileEffectLayer({
  effect,
  className,
}: ProfileEffectLayerProps) {
  if (effect === "none") return null;

  if (effect === "aurora-curtain") {
    return (
      <div aria-hidden="true" className={`${styles.effectLayer} ${className ?? ""}`}>
        <div className={styles.auroraCurtain} />
      </div>
    );
  }

  if (effect === "prism-shimmer") {
    return (
      <div aria-hidden="true" className={`${styles.effectLayer} ${className ?? ""}`}>
        <div className={styles.prismShimmer} />
      </div>
    );
  }

  if (effect === "fireflies" || effect === "sparkle-dust") {
    const cls = effect === "fireflies" ? styles.firefly : styles.sparkle;
    return (
      <div aria-hidden="true" className={`${styles.effectLayer} ${className ?? ""}`}>
        {STAR_POSITIONS.map((p, idx) => (
          <span
            key={idx}
            className={`${styles.particle} ${cls}`}
            style={{
              left: p.left,
              top: p.top,
              animationDelay: p.delay,
              animationDuration: p.dur,
            }}
          />
        ))}
      </div>
    );
  }

  if (effect === "shooting-stars") {
    return (
      <div aria-hidden="true" className={`${styles.effectLayer} ${className ?? ""}`}>
        {STAR_POSITIONS.slice(0, 3).map((p, idx) => (
          <span
            key={idx}
            className={`${styles.particle} ${styles.shootingStar}`}
            style={{
              left: p.left,
              top: p.top,
              animationDelay: `${idx * 1.4}s`,
              animationDuration: "3.8s",
            }}
          />
        ))}
      </div>
    );
  }

  const particleClass =
    effect === "falling-petals"
      ? styles.petal
      : effect === "snowfall"
        ? styles.snow
        : effect === "cyber-rain"
          ? styles.rainDrop
          : effect === "rain-glass"
            ? styles.glassDrop
            : effect === "floating-embers"
              ? styles.ember
              : styles.confetti;

  return (
    <div aria-hidden="true" className={`${styles.effectLayer} ${className ?? ""}`}>
      {PARTICLE_SLOTS.map((p, idx) => (
        <span
          key={idx}
          className={`${styles.particle} ${particleClass}`}
          style={{
            left: p.left,
            animationDelay: p.delay,
            animationDuration: effect === "cyber-rain" ? "2.1s" : p.dur,
            background: effect === "confetti-celebration" ? p.color : undefined,
          }}
        />
      ))}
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
  starlight: styles.bgStarlight,
  "grid-fade": styles.bgGridFade,
  "aurora-veil": styles.bgAuroraVeil,
  "grain-silk": styles.bgGrainSilk,
  "radial-spotlight": styles.bgSpotlight,
  bokeh: styles.bgBokeh,
};

export const ProfileBackgroundLayer = memo(function ProfileBackgroundLayer({
  style,
  className,
}: ProfileBackgroundLayerProps) {
  const effectCls = BG_EFFECT_CLASS[style.backgroundEffect];
  if (!style.backgroundImageUrl && !effectCls) return null;

  return (
    <div aria-hidden="true" className={`${styles.bgLayer} ${className ?? ""}`}>
      {style.backgroundImageUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={style.backgroundImageUrl} alt="" className={styles.bgImg} />
          <div className={styles.bgScrim} />
        </>
      )}
      {effectCls && <div className={`${styles.bgLayer} ${effectCls}`} />}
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

function CustomTagIcon({ icon, size }: { icon: CustomTagIconId; size: number }) {
  switch (icon) {
    case "flame":
      return <Flame size={size} />;
    case "book":
      return <BookOpen size={size} />;
    case "headphones":
      return <Headphones size={size} />;
    case "coffee":
      return <Coffee size={size} />;
    case "code":
      return <Code2 size={size} />;
    case "star":
      return <Star size={size} />;
    case "moon":
      return <Moon size={size} />;
    case "compass":
      return <Compass size={size} />;
    case "zap":
      return <Zap size={size} />;
    case "heart":
      return <Heart size={size} />;
    case "trophy":
      return <Trophy size={size} />;
    default:
      return <Sparkles size={size} />;
  }
}

export const StyledDisplayName = memo(function StyledDisplayName({
  name,
  style,
  className,
  tagSize = "sm",
}: StyledDisplayNameProps) {
  const effectCls =
    style.nameEffect === "gradient"
      ? styles.nameGradient
      : style.nameEffect === "shimmer"
        ? styles.nameShimmer
        : style.nameEffect === "neon-glow"
          ? styles.nameNeon
          : style.nameEffect === "rainbow"
            ? styles.nameRainbow
            : style.nameEffect === "ember"
              ? styles.nameEmber
              : style.nameEffect === "frost"
                ? styles.nameFrost
                : style.nameEffect === "sunset"
                  ? styles.nameSunset
                  : "";

  return (
    <span className={`${styles.displayNameWrap} ${className ?? ""}`}>
      <span className={`${styles.displayNameText} ${effectCls}`}>{name}</span>
      {style.customTag && (
        <span
          className={`${styles.customTagPill} ${
            tagSize === "md" ? styles.customTagMd : ""
          }`}
        >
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
    <div className={`${styles.thoughtWrap} ${className ?? ""}`}>
      <span className={`${styles.thoughtBubble} ${compact ? styles.thoughtCompact : ""}`}>
        {cleanEmoji && <span aria-hidden="true">{cleanEmoji}</span>}
        {cleanText && (
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {cleanText}
          </span>
        )}
      </span>
      <span aria-hidden="true" className={styles.thoughtDotLarge} />
      <span aria-hidden="true" className={styles.thoughtDotSmall} />
    </div>
  );
});
