"use client";
// The Dashboard's identity card: the student's own photo, banner, name, title and level, from what they set in their profile.
// It replaces the pixel artwork while Sylf World is in development (PixelCompanionCard stays for when World returns).
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, User } from "lucide-react";
import styles from "./ProfileIdentityCard.module.css";

export interface ProfileIdentity {
  name?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  activeTitle?: string | null;
  level?: number | null;
  hunterRank?: string | null;
}

export function ProfileIdentityCard({ user }: { user: ProfileIdentity }) {
  const display = user.name?.trim() || user.username || "Scholar";
  const handle = user.username && user.username !== display ? `@${user.username}` : null;
  return (
    <div className={styles.card}>
      <div className={styles.banner} aria-hidden="true">
        {user.bannerUrl ? <Image src={user.bannerUrl} alt="" width={512} height={168} unoptimized /> : null}
      </div>
      <div className={styles.body}>
        <div className={styles.avatar}>
          {user.avatarUrl ? (
            <Image src={user.avatarUrl} alt={`${display}'s profile photo`} width={192} height={192} unoptimized />
          ) : (
            <User size={34} aria-hidden="true" />
          )}
        </div>
        <h2 className={styles.name}>{display}</h2>
        {handle ? <p className={styles.handle}>{handle}</p> : null}
        <p className={styles.meta}>
          <span className={styles.title}>{user.activeTitle || "Scholar"}</span>
          <span className={styles.dot} aria-hidden="true">·</span>
          <span>Lv {user.level || 1}</span>
          <span className={styles.dot} aria-hidden="true">·</span>
          <span>{user.hunterRank || "E"}-Rank</span>
        </p>
        {user.username ? (
          <Link href={`/profile/${user.username}`} className={styles.link}>
            View profile <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
