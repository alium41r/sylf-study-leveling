"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Link2,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type {
  SocialFriend,
  SocialFriendRequest,
  StoryItem,
  StudyServer,
} from "@/lib/social-rooms";
import { extractProfileStyle } from "@/lib/profile-style";
import { DecoratedAvatar } from "@/app/components/profile/ProfileVisuals";
import { SimpleSwap } from "@/app/components/super-simple";
import styles from "./ChannelsStage.module.css";
import mine from "./YourPeople.module.css";
import { useStudyWithFriend } from "../useStudyWithFriend";

export interface YourPeopleCurrentUser {
  id: number;
  name?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  characterConfig?: Record<string, unknown> | null;
}

export interface YourPeopleStageProps {
  currentUser: YourPeopleCurrentUser | null;
  friends: SocialFriend[];
  requests: SocialFriendRequest[];
  stories: StoryItem[];
  servers: StudyServer[];
  hasActiveParty?: boolean;
  /** Optional shared 1 Hz timestamp from SocialRoomsContext (`useSocialStudyNow()`). */
  nowMs?: number;
  actionLoadingRequestId?: number | null;
  invitingFriendId?: number | null;
  invitedFriendIds?: number[];
  onAddFriend: () => void;
  onNewStory: () => void;
  onViewStory: (storyId: string) => void;
  onCreateServer: () => void;
  onJoinServerWithInvite: () => void;
  onSelectServer?: (serverId: string) => void;
  onAcceptRequest: (requestId: number) => void;
  onDeclineRequest: (requestId: number) => void;
  onMessageFriend: (friendId: number) => void;
  onInviteToParty?: (friendId: number) => void;
  onOpenProfile: (username: string) => void;
}

type StatusFilter = "ALL" | "STUDYING" | "ONLINE";
type SortBy = "STUDY_TIME" | "ACTIVE" | "LEVEL" | "NAME";

export function formatStudyHHMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function getLiveFriendSeconds(friend: SocialFriend, nowMs: number): number {
  if (friend.isStudying && friend.activeSessionStartedAt) {
    const started = new Date(friend.activeSessionStartedAt).getTime();
    if (Number.isFinite(started)) {
      const elapsed = Math.max(0, Math.floor((nowMs - started) / 1000));
      return (friend.completedTodaySeconds ?? friend.todaySeconds) + elapsed;
    }
  }
  return friend.todaySeconds;
}

export function YourPeopleStage({
  currentUser,
  friends,
  requests,
  stories,
  servers,
  hasActiveParty = false,
  nowMs: externalNowMs,
  actionLoadingRequestId = null,
  invitingFriendId = null,
  invitedFriendIds = [],
  onAddFriend,
  onNewStory,
  onViewStory,
  onCreateServer,
  onJoinServerWithInvite,
  onSelectServer,
  onAcceptRequest,
  onDeclineRequest,
  onMessageFriend,
  onInviteToParty,
  onOpenProfile,
}: YourPeopleStageProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [sortBy, setSortBy] = useState<SortBy>("ACTIVE");
  const [filterQuery, setFilterQuery] = useState("");
  const [serversCollapsed, setServersCollapsed] = useState(false);
  const [serversDismissed, setServersDismissed] = useState(false);
  const { studyWith, pendingFriendId, error: studyError, clearError } = useStudyWithFriend();

  const anyStudying = useMemo(() => friends.some((f) => f.isStudying), [friends]);
  const [localNowMs, setLocalNowMs] = useState(() => Date.now());

  // Fallback 1 Hz visible-only ticker when parent does not provide shared nowMs
  useEffect(() => {
    if (externalNowMs !== undefined || !anyStudying) return;
    if (typeof document === "undefined") return;

    let timer: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (timer || document.hidden) return;
      setLocalNowMs(Date.now());
      timer = setInterval(() => {
        if (!document.hidden) {
          setLocalNowMs(Date.now());
        }
      }, 1000);
    };

    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [externalNowMs, anyStudying]);

  const nowMs = externalNowMs ?? localNowMs;

  const studyingCount = useMemo(
    () => friends.filter((f) => f.isStudying).length,
    [friends]
  );
  const studyingFriends = useMemo(
    () =>
      friends
        .filter((f) => f.isStudying)
        .sort((a, b) => getLiveFriendSeconds(b, nowMs) - getLiveFriendSeconds(a, nowMs)),
    [friends, nowMs]
  );
  const onlineCount = useMemo(
    () => friends.filter((f) => f.isOnline || f.isStudying).length,
    [friends]
  );
  const friendById = useMemo(
    () => new Map(friends.map((f) => [f.id, f])),
    [friends]
  );

  const filteredFriends = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const list = friends.filter((f) => {
      if (statusFilter === "STUDYING" && !f.isStudying) return false;
      if (statusFilter === "ONLINE" && !f.isOnline && !f.isStudying) return false;
      if (!q) return true;
      return (
        (f.name ?? "").toLowerCase().includes(q) ||
        f.username.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "NAME") {
        return (a.name || a.username).localeCompare(b.name || b.username);
      }
      if (sortBy === "LEVEL") {
        return (b.level ?? 0) - (a.level ?? 0);
      }
      if (sortBy === "ACTIVE") {
        const score = (f: SocialFriend) => (f.isStudying ? 2 : f.isOnline ? 1 : 0);
        const diff = score(b) - score(a);
        if (diff !== 0) return diff;
      }
      return getLiveFriendSeconds(b, nowMs) - getLiveFriendSeconds(a, nowMs);
    });
  }, [friends, statusFilter, sortBy, filterQuery, nowMs]);

  const selfDisplayName = currentUser?.name || currentUser?.username || "Your story";

  return (
    <section
      className={`${styles.stageRoot} ${styles.interfaceText}`}
      aria-labelledby="your-people-heading"
    >
      {/* Top Bar */}
      <header className={styles.stageHeader}>
        <div className={styles.stageTitleGroup}>
          <h1 id="your-people-heading" className={`${styles.stageTitle} ${styles.voiceTitle}`}>
            Your people
          </h1>
        </div>
        <div className={styles.stageActions}>
          <button
            type="button"
            onClick={onAddFriend}
            className={styles.btnSecondary}
          >
            <Plus size={15} />
            <span>Add friend</span>
          </button>
        </div>
      </header>

      <div className={styles.stageBody}>
        {/* Inline Pending Friend Requests */}
        {requests.length > 0 && (
          <div className={styles.requestsSection}>
            <div className="flex items-center justify-between">
              <span className={styles.sectionEyebrow}>
                Pending requests ({requests.length})
              </span>
            </div>
            <div className={styles.requestsGrid}>
              {requests.map((req) => {
                const busy = actionLoadingRequestId === req.id;
                const display = req.sender.name || req.sender.username;
                return (
                  <div key={req.id} className={styles.requestCard}>
                    <button
                      type="button"
                      onClick={() => onOpenProfile(req.sender.username)}
                      className="flex items-center gap-2.5 min-w-0 bg-transparent border-0 p-0 text-left cursor-pointer"
                    >
                      <DecoratedAvatar
                        avatarUrl={req.sender.avatarUrl}
                        name={display}
                        username={req.sender.username}
                        size={36}
                        style={extractProfileStyle(req.sender.characterConfig)}
                        compact
                        fallbackClassName={styles.avatarFallback}
                      />
                      <span className="min-w-0 flex flex-col">
                        <span className="text-[13px] font-semibold truncate">
                          {display}
                        </span>
                        <span
                          className={`${styles.instrumentReadout} text-[11px] truncate`}
                          style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                        >
                          @{req.sender.username} · Rank {req.sender.hunterRank} · Lv.{" "}
                          {req.sender.level}
                        </span>
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onAcceptRequest(req.id)}
                        className={`${styles.btnAccent} ${mine.actionBtn}`}
                        aria-label={`Accept friend request from ${display}`}
                      >
                        <Check size={13} />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeclineRequest(req.id)}
                        className={`${styles.btnSecondary} ${mine.actionBtn}`}
                        aria-label={`Decline friend request from ${display}`}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {studyError && (
          <p className={mine.errorLine} role="alert">
            <span>{studyError}</span>
            <button type="button" onClick={clearError}>
              Dismiss
            </button>
          </p>
        )}

        {/* Studying-now hero */}
        {friends.length > 0 && (
          <section
            className={mine.hero}
            aria-label="Studying now"
            // Super Simple shows the section only when someone is studying: then its Study together buttons are the core action.
            data-simple-hide={studyingFriends.length === 0 ? "" : undefined}
          >
            <div className={mine.heroHead}>
              <h2 className={mine.heroTitle}>
                <span className={styles.liveDot} aria-hidden="true" />
                Studying now
              </h2>
              <span className={mine.heroCount} data-simple-decor>{studyingCount}</span>
            </div>
            {studyingFriends.length === 0 ? (
              <p className={mine.heroEmpty}>
                <Users size={16} aria-hidden="true" />
                <span>Nobody is studying right now. Start a session and invite someone.</span>
              </p>
            ) : (
              <div className={mine.heroScroller} role="list">
                {studyingFriends.map((friend) => {
                  const displayName = friend.name || friend.username;
                  return (
                    <div key={friend.id} role="listitem" className={mine.heroCard}>
                      <button
                        type="button"
                        className={mine.heroIdentity}
                        onClick={() => onOpenProfile(friend.username)}
                        aria-label={`Open ${displayName}'s profile`}
                      >
                        <DecoratedAvatar
                          avatarUrl={friend.avatarUrl}
                          name={displayName}
                          username={friend.username}
                          size={56}
                          style={extractProfileStyle(friend.characterConfig)}
                          presence="studying"
                          compact={false}
                          fallbackClassName={styles.avatarFallback}
                        />
                        <span className={mine.heroName}>{displayName}</span>
                      </button>
                      <span className={mine.heroTime}>
                        {formatStudyHHMMSS(getLiveFriendSeconds(friend, nowMs))}
                      </span>
                      <button
                        type="button"
                        disabled={pendingFriendId !== null}
                        onClick={() => void studyWith(friend.id)}
                        className={`${styles.btnAccent} ${mine.actionBtn} ${mine.actionBtnWide}`}
                      >
                        <Users size={14} />
                        <span>{pendingFriendId === friend.id ? "Joining..." : "Study together"}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Stories Strip */}
        <div className={styles.storiesSection} data-simple-hide>
          <span className={styles.sectionEyebrow}>Stories</span>
          <div className={styles.storiesStrip} role="list" aria-label="Stories">
            <div role="listitem">
              <button
                type="button"
                onClick={onNewStory}
                className={styles.storyBtn}
                aria-label="Add to your story"
              >
                <span className={`${styles.storyRing} ${styles.storyRingSelf}`}>
                  <span className={styles.storyRingInner}>
                    <DecoratedAvatar
                      avatarUrl={currentUser?.avatarUrl}
                      name={selfDisplayName}
                      username={currentUser?.username}
                      size={50}
                      style={extractProfileStyle(currentUser?.characterConfig)}
                      compact
                      fallbackClassName={styles.avatarFallback}
                    />
                  </span>
                  <span className={styles.storyPlusBadge} aria-hidden="true">
                    <Plus size={13} strokeWidth={2.75} />
                  </span>
                </span>
                <span className={styles.storyLabel}>Your story</span>
              </button>
            </div>

            {stories.map((story) => {
              const viewed = Boolean(story.viewedByMe);
              return (
                <div key={story.id} role="listitem">
                  <button
                    type="button"
                    onClick={() => onViewStory(story.id)}
                    className={styles.storyBtn}
                    aria-label={`View ${story.authorName || story.authorUsername}'s story`}
                  >
                    <span
                      className={`${styles.storyRing} ${
                        viewed ? styles.storyRingViewed : styles.storyRingUnviewed
                      }`}
                    >
                      <span
                        className={styles.storyRingInner}
                        style={
                          story.kind === "text" && story.backgroundHex
                            ? { background: story.backgroundHex }
                            : undefined
                        }
                      >
                        {story.kind === "picture" && story.imageDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={story.imageDataUrl}
                            alt=""
                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          />
                        ) : (
                          <DecoratedAvatar
                            avatarUrl={story.authorAvatarUrl}
                            name={story.authorName}
                            username={story.authorUsername}
                            size={46}
                            style={extractProfileStyle(
                              story.authorId === currentUser?.id
                                ? currentUser?.characterConfig
                                : friendById.get(story.authorId)?.characterConfig
                            )}
                            compact
                            fallbackClassName={styles.avatarFallback}
                          />
                        )}
                      </span>
                    </span>
                    <span className={styles.storyLabel}>
                      {story.authorId === currentUser?.id
                        ? "You"
                        : story.authorName || story.authorUsername}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Empty-Server Box (or compact collapsible strip when servers exist) */}
        {servers.length === 0 ? (
          <div className={styles.emptyServerBox} data-simple-hide>
            <p className={styles.emptyServerText}>
              You&apos;re not in a server yet. Make one, or get someone to invite you.
            </p>
            <div className={styles.emptyServerActions}>
              <button
                type="button"
                onClick={onCreateServer}
                className={styles.btnAccent}
              >
                <Plus size={15} />
                <span>Create a server</span>
              </button>
              <button
                type="button"
                onClick={onJoinServerWithInvite}
                className={styles.btnSecondary}
              >
                <Link2 size={14} />
                <span>Join with an invite</span>
              </button>
            </div>
          </div>
        ) : (
          !serversDismissed && (
            <div className={styles.compactServerStrip} data-simple-hide>
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <button
                  type="button"
                  onClick={() => setServersCollapsed((prev) => !prev)}
                  className={styles.btnGhost}
                  aria-expanded={!serversCollapsed}
                >
                  {serversCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                  <span>
                    Your servers ({servers.length})
                  </span>
                </button>

                {!serversCollapsed &&
                  servers.slice(0, 6).map((srv) => (
                    <button
                      key={srv.id}
                      type="button"
                      onClick={() => onSelectServer?.(srv.id)}
                      className={styles.filterPill}
                    >
                      {srv.icon && <span aria-hidden="true">{srv.icon}</span>}
                      <span>{srv.name}</span>
                    </button>
                  ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onCreateServer}
                  className={styles.btnGhost}
                >
                  <Plus size={13} />
                  <span>New</span>
                </button>
                <button
                  type="button"
                  onClick={onJoinServerWithInvite}
                  className={styles.btnGhost}
                >
                  <Link2 size={13} />
                  <span>Join</span>
                </button>
                <button
                  type="button"
                  onClick={() => setServersDismissed(true)}
                  className={styles.sectionPlusBtn}
                  aria-label="Dismiss servers strip"
                  title="Dismiss"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )
        )}

        {/* Friends Roster or Empty State */}
        {friends.length === 0 ? (
          <p className={styles.emptyFriendsCopy}>
            <SimpleSwap simple={<>No friends yet</>}>
              No friends yet. Add someone by username, or accept a request below.
            </SimpleSwap>
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Controls: Filter Pills + Inline Search + Sort Select */}
            <div className={styles.rosterControls} data-simple-hide>
              <div className={styles.filterPills} role="tablist" aria-label="Filter friends">
                <button
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === "ALL"}
                  onClick={() => setStatusFilter("ALL")}
                  className={`${styles.filterPill} ${
                    statusFilter === "ALL" ? styles.filterPillActive : ""
                  }`}
                >
                  <span>All</span>
                  <span className={styles.instrumentReadout}>{friends.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === "STUDYING"}
                  onClick={() => setStatusFilter("STUDYING")}
                  className={`${styles.filterPill} ${
                    statusFilter === "STUDYING" ? styles.filterPillActive : ""
                  }`}
                >
                  <span className={styles.liveDot} aria-hidden="true" />
                  <span>Studying</span>
                  <span className={styles.instrumentReadout}>{studyingCount}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === "ONLINE"}
                  onClick={() => setStatusFilter("ONLINE")}
                  className={`${styles.filterPill} ${
                    statusFilter === "ONLINE" ? styles.filterPillActive : ""
                  }`}
                >
                  <span>Online</span>
                  <span className={styles.instrumentReadout}>{onlineCount}</span>
                </button>
              </div>

              <div className={styles.rosterRightControls}>
                <div className={styles.inlineSearch}>
                  <Search size={14} className={styles.searchInsetIcon} aria-hidden="true" />
                  <input
                    type="text"
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    placeholder="Filter friends..."
                    aria-label="Filter friends"
                    className={`${styles.searchInset} ${mine.formControl}`}
                  />
                </div>

                <div className={styles.sortSelectWrap}>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortBy)}
                    aria-label="Sort friends"
                    className={`${styles.sortSelect} ${mine.formControl}`}
                  >
                    <option value="STUDY_TIME">Study time</option>
                    <option value="ACTIVE">Active</option>
                    <option value="LEVEL">Level</option>
                    <option value="NAME">Name</option>
                  </select>
                  <ChevronDown size={13} className={styles.sortChevron} aria-hidden="true" />
                </div>
              </div>
            </div>

            {filteredFriends.length === 0 ? (
              <p className={styles.emptyFriendsCopy}>
                <SimpleSwap simple={<>No matches</>}>No friends match that filter.</SimpleSwap>
              </p>
            ) : (
              <div className={`${styles.friendsGrid} ${mine.rosterGrid}`}>
                {filteredFriends.map((friend) => {
                  const displayName = friend.name || friend.username;
                  const liveSeconds = getLiveFriendSeconds(friend, nowMs);
                  const isInvited = invitedFriendIds.includes(friend.id);
                  const isInviting = invitingFriendId === friend.id;

                  return (
                    <article
                      key={friend.id}
                      className={`${styles.friendCard} ${
                        friend.isStudying ? styles.friendCardStudying : ""
                      }`}
                    >
                      <div className={styles.friendCardHead} data-simple-hide>
                        {friend.isStudying ? (
                          <span className={styles.statusBadgeStudying}>
                            <span className={styles.liveDot} aria-hidden="true" />
                            <span>Studying</span>
                          </span>
                        ) : friend.isOnline ? (
                          <span className={styles.statusBadgeOnline}>
                            <span
                              className={styles.liveDot}
                              style={{ background: "var(--aloft-positive-mark, var(--accent-green))" }}
                              aria-hidden="true"
                            />
                            <span>Online</span>
                          </span>
                        ) : (
                          <span className={styles.statusBadgeOffline}>Offline</span>
                        )}

                        <span
                          className={`${styles.instrumentReadout} text-[11px] flex items-center gap-2`}
                          style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                        >
                          {friend.hunterRank && <span>Rank {friend.hunterRank}</span>}
                          {friend.level !== null && <span>Lv. {friend.level}</span>}
                          {typeof friend.streakDays === "number" && friend.streakDays > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <Flame size={11} aria-hidden="true" />
                              {friend.streakDays}d
                            </span>
                          )}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenProfile(friend.username)}
                        className={styles.friendIdentityBtn}
                      >
                        <DecoratedAvatar
                          avatarUrl={friend.avatarUrl}
                          name={displayName}
                          username={friend.username}
                          size={52}
                          style={extractProfileStyle(friend.characterConfig)}
                          presence={
                            friend.isStudying
                              ? "studying"
                              : friend.isOnline
                                ? "online"
                                : "offline"
                          }
                          compact={false}
                          fallbackClassName={styles.avatarFallback}
                        />
                        <span className="min-w-0 flex flex-col">
                          <span className="text-[14px] font-semibold truncate">
                            {displayName}
                          </span>
                          <span
                            className="text-[12px] truncate"
                            style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                          >
                            @{friend.username}
                          </span>
                          {friend.activeTitle && (
                            <span
                              data-simple-hide
                              className="text-[11px] truncate"
                              style={{ color: "var(--aloft-accent-ink, var(--accent-text-light))" }}
                            >
                              {friend.activeTitle}
                            </span>
                          )}
                        </span>
                      </button>

                      <div className={styles.friendStatsBox} data-simple-hide>
                        <span
                          className="text-[11px]"
                          style={{ color: "var(--aloft-ink-faint, var(--text-muted))" }}
                        >
                          Today
                        </span>
                        <span
                          className={`${styles.instrumentReadout} text-[15px] font-semibold`}
                          style={{
                            color: friend.isStudying
                              ? "var(--aloft-positive, var(--status-green))"
                              : "var(--aloft-ink, var(--text-primary))",
                          }}
                        >
                          {formatStudyHHMMSS(liveSeconds)}
                        </span>
                      </div>

                      <div className={`${styles.friendActions} ${mine.actionsRow}`}>
                        <button
                          type="button"
                          disabled={pendingFriendId !== null}
                          onClick={() => void studyWith(friend.id)}
                          className={`${styles.btnAccent} ${mine.actionBtn} flex-1`}
                        >
                          <Users size={14} />
                          <span>
                            {pendingFriendId === friend.id ? "Joining..." : "Study together"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onMessageFriend(friend.id)}
                          className={`${styles.btnSecondary} ${mine.actionBtn}`}
                          aria-label={`Message ${displayName}`}
                        >
                          <MessageSquare size={14} />
                          <span>Message</span>
                        </button>

                        {hasActiveParty && onInviteToParty && (
                          <button
                            type="button"
                            disabled={isInviting || isInvited}
                            onClick={() => onInviteToParty(friend.id)}
                            className={`${styles.btnSecondary} ${mine.actionBtn}`}
                            data-simple-hide
                            title="Invite to Focus Room"
                            aria-label={`Invite ${displayName} to your focus room`}
                          >
                            {isInvited ? <Check size={14} /> : <Sparkles size={14} />}
                            <span>{isInvited ? "Invited" : isInviting ? "Sending..." : "Invite"}</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
