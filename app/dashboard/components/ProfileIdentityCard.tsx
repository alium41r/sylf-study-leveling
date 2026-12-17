"use client";
// The Dashboard's identity card. It is the socials profile card, drawn by the same engines (ProfileVisuals and the
// Profile Studio style saved in characterConfig), so the student's banner, colours, effects, avatar frame and name
// style look the same here as in Social. "View profile" opens the one profile there is: the socials profile modal.
// It replaces the pixel artwork while Sylf World is in development (PixelCompanionCard stays for when World returns).
import { useMemo, type CSSProperties } from "react";
import { ArrowUpRight, Pencil } from "lucide-react";
import { useProfileModal } from "@/app/components/ProfileModalContext";
import {
  DecoratedAvatar,
  ProfileBackgroundLayer,
  ProfileBanner,
  ProfileEffectLayer,
  StatusThoughtBubble,
  StyledDisplayName,
  profileCardSkinClass,
  profileSurfaceTone,
} from "@/app/components/profile/ProfileVisuals";
import { compileProfileStyleVars, extractProfileStyle } from "@/lib/profile-style";
import styles from "./ProfileIdentityCard.module.css";

export interface ProfileIdentity {
  name?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  activeTitle?: string | null;
  level?: number | null;
  hunterRank?: string | null;
  characterConfig?: unknown;
  activeSessionStartedAt?: string | null;
}

export function ProfileIdentityCard({ user, compact = false }: { user: ProfileIdentity; compact?: boolean }) {
  const { openProfile } = useProfileModal();
  const style = useMemo(() => extractProfileStyle(user.characterConfig), [user.characterConfig]);
  const vars = useMemo(() => compileProfileStyleVars(style), [style]);
  const display = user.name?.trim() || user.username || "Scholar";
  const username = user.username;
  return (
    <div className={`${styles.card} ${profileCardSkinClass(style)} ${compact ? styles.compact : ""}`} style={vars as CSSProperties}>
      <ProfileBackgroundLayer style={style} />
      <ProfileEffectLayer effect={style.profileEffect} density={style.effectDensity} surface={profileSurfaceTone(style)} accent={style.accentColor ?? style.nameColor} />
      <div className={styles.inner}>
        <div className={styles.bannerWrap}>
          <ProfileBanner bannerUrl={user.bannerUrl} style={style} height={compact ? 56 : 84} />
        </div>
        <div className={styles.body}>
          {username ? (
            <button type="button" className={styles.edit} aria-label="Customize profile" title="Customize profile" onClick={() => openProfile(username, { mode: "customize" })}>
              <Pencil size={14} aria-hidden="true" />
            </button>
          ) : null}
          <div className={styles.avatarRow}>
            <div className={styles.avatarScale}>
              <DecoratedAvatar avatarUrl={user.avatarUrl} name={user.name} username={username} size={84} style={style} presence={user.activeSessionStartedAt ? "studying" : "online"} plate plateWidth={4} />
            </div>
            {style.statusEmoji || style.statusText ? (
              <div className={styles.thought}><StatusThoughtBubble emoji={style.statusEmoji} text={style.statusText} compact /></div>
            ) : null}
          </div>
          <div className={styles.identityText}>
            <h2 className={styles.name} aria-label={display}><StyledDisplayName name={display} style={style} tagSize="sm" /></h2>
            {username ? (
              <p className={styles.handle}>
                @{username}
                {style.pronouns ? <><span aria-hidden="true"> · </span>{style.pronouns}</> : null}
              </p>
            ) : null}
            <p className={styles.meta}>
              <span className={styles.title}>{user.activeTitle || "Scholar"}</span>
              <span aria-hidden="true">·</span>
              <span>Lv {user.level || 1}</span>
              <span aria-hidden="true">·</span>
              <span>{user.hunterRank || "E"}-Rank</span>
            </p>
          </div>
          {username ? (
            <button type="button" className={styles.link} onClick={() => openProfile(username)}>
              View profile <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
