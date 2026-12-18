"use client";

import React, { useId, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Link2, Search, Trash2, Upload, X } from "lucide-react";
import { TargetPixelCompanion } from "@/app/components/companion/TargetPixelCompanion";
import { PixelCrest } from "@/app/social/components/comms/CommsParts";
import { fadeVariants, tabContentVariants, tapPress } from "@/lib/motion";
import type { SocialFriend } from "@/lib/social-rooms";
import { AloftTabBar, MotionRoomsDialog, type AloftTabOption } from "./ServerModal";
import { downscaleImageToWebp } from "./StoryModal";
import styles from "./RoomsModals.module.css";

export type NewMessageTab = "dm" | "group";

/** A group needs you plus at least this many others. */
export const MIN_GROUP_OTHERS = 2;

export interface CreateGroupInput {
  name: string;
  avatarUrl: string | null;
  memberIds: number[];
}

export interface NewMessageModalProps {
  open?: boolean;
  initialTab?: NewMessageTab;
  friends: SocialFriend[];
  onClose: () => void;
  onStartDm: (friendId: number) => void | Promise<void | boolean>;
  onCreateGroup: (input: CreateGroupInput) => void | Promise<void | boolean>;
}

const MESSAGE_TABS: ReadonlyArray<AloftTabOption<NewMessageTab>> = [
  { id: "dm", label: "Direct message" },
  { id: "group", label: "New group" },
];

export function NewMessageModal({
  open = true,
  initialTab = "dm",
  friends,
  onClose,
  onStartDm,
  onCreateGroup,
}: NewMessageModalProps) {
  const titleId = useId();

  return (
    <MotionRoomsDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className={styles.dialogMd}
    >
      <NewMessageModalBody
        key={open ? `open:${initialTab}` : "closed"}
        titleId={titleId}
        initialTab={initialTab}
        friends={friends}
        onClose={onClose}
        onStartDm={onStartDm}
        onCreateGroup={onCreateGroup}
      />
    </MotionRoomsDialog>
  );
}

function NewMessageModalBody({
  titleId,
  initialTab,
  friends,
  onClose,
  onStartDm,
  onCreateGroup,
}: {
  titleId: string;
  initialTab: NewMessageTab;
  friends: SocialFriend[];
  onClose: () => void;
  onStartDm: (friendId: number) => void | Promise<void | boolean>;
  onCreateGroup: (input: CreateGroupInput) => void | Promise<void | boolean>;
}) {
  const reducedMotion = useReducedMotion() ?? false;
  const groupNameId = useId();
  const groupUrlId = useId();

  const [tab, setTab] = useState<NewMessageTab>(initialTab);
  const [dmQuery, setDmQuery] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [groupName, setGroupName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);

  const filteredDmFriends = useMemo(() => {
    const q = dmQuery.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.username.toLowerCase().includes(q) ||
        (f.name ?? "").toLowerCase().includes(q)
    );
  }, [friends, dmQuery]);

  const filteredGroupFriends = useMemo(() => {
    const q = groupQuery.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.username.toLowerCase().includes(q) ||
        (f.name ?? "").toLowerCase().includes(q)
    );
  }, [friends, groupQuery]);

  const toggleMember = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleStartDm = async (friendId: number) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await onStartDm(friendId);
      if (res !== false) onClose();
      else setError("Could not start direct message.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start direct message.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmblemFile = async (file: File) => {
    setError(null);
    try {
      const webp = await downscaleImageToWebp(file, 400);
      setAvatarUrl(webp);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process emblem.");
    }
  };

  const canCreateGroup =
    groupName.trim().length > 0 && selectedIds.length >= MIN_GROUP_OTHERS && !busy;
  const selectedFriends = selectedIds
    .map((id) => friends.find((f) => f.id === id))
    .filter((f): f is SocialFriend => Boolean(f));
  const missingMembers = Math.max(0, MIN_GROUP_OTHERS - selectedIds.length);

  const handleSubmitGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!groupName.trim()) {
      setError("Give your group a name.");
      return;
    }
    if (selectedIds.length < MIN_GROUP_OTHERS) {
      setError(`Pick at least ${MIN_GROUP_OTHERS} friends. For just one person, send a direct message.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await onCreateGroup({
        name: groupName.trim(),
        avatarUrl: avatarUrl.trim() || null,
        memberIds: selectedIds,
      });
      if (res !== false) onClose();
      else setError("Couldn't create the group. Check your connection and try again.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the group.");
    } finally {
      setBusy(false);
    }
  };

  const renderAvatar = (f: SocialFriend) => {
    const label = f.name || f.username;
    return (
      <span className={styles.friendAvatar}>
        {f.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={f.avatarUrl} alt="" />
        ) : f.companion &&
          !f.companion.unavailable &&
          (f.companion.config || f.companion.creation) ? (
          <TargetPixelCompanion
            companion={f.companion}
            size={32}
            label={`${label} companion`}
          />
        ) : (
          label.charAt(0).toUpperCase() || "S"
        )}
        {(f.isOnline || f.isStudying) && (
          <span className={styles.statusDot} aria-label="Online" />
        )}
      </span>
    );
  };

  return (
    <div data-new-message-sheet>
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          {tab === "group" ? "New group" : "New message"}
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

      <AloftTabBar
        tabs={MESSAGE_TABS}
        activeTab={tab}
        onChange={(next) => {
          setTab(next);
          setError(null);
        }}
        ariaLabel="Message type"
      />

      <motion.div
        key={tab}
        variants={reducedMotion ? fadeVariants : tabContentVariants}
        initial="initial"
        animate="animate"
      >
      {tab === "dm" ? (
        <div className={styles.body} role="tabpanel">
          <div className={styles.searchWrap}>
            <Search size={15} className={styles.searchIcon} />
            <input
              type="text"
              className={`${styles.input} ${styles.searchInput}`}
              placeholder="Search friends..."
              aria-label="Search friends"
              value={dmQuery}
              onChange={(e) => setDmQuery(e.target.value)}
              autoFocus
            />
          </div>

          {friends.length === 0 ? (
            <p className={styles.helper}>No friends added yet.</p>
          ) : filteredDmFriends.length === 0 ? (
            <p className={styles.helper}>No matching friends found.</p>
          ) : (
            <div className={styles.friendList}>
              {filteredDmFriends.map((f) => (
                <motion.button
                  key={f.id}
                  type="button"
                  className={styles.friendRow}
                  disabled={busy}
                  whileTap={reducedMotion ? undefined : tapPress}
                  onClick={() => void handleStartDm(f.id)}
                >
                  <span className={styles.friendLeft}>
                    {renderAvatar(f)}
                    <span className={styles.friendNames}>
                      <span className={styles.friendDisplay}>
                        {f.name || f.username}
                      </span>
                      <span className={styles.friendSub}>
                        @{f.username}
                        {f.isStudying ? " · Studying" : f.isOnline ? " · Online" : ""}
                      </span>
                    </span>
                  </span>
                </motion.button>
              ))}
            </div>
          )}

          {error && (
            <p className={styles.errorText} role="alert">
              {error}
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmitGroup}>
          <div className={styles.body} role="tabpanel">
            <div className={styles.groupHeaderRow}>
              <span className={styles.emblemPreview}>
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarUrl} alt="Group emblem preview" />
                ) : (
                  <PixelCrest seed={`new:${groupName || "group"}`} size={56} />
                )}
              </span>

              <div className={styles.field} style={{ flex: 1 }}>
                <label htmlFor={groupNameId} className={styles.label}>
                  Group name
                </label>
                <input
                  id={groupNameId}
                  type="text"
                  className={styles.input}
                  placeholder="Study squad"
                  value={groupName}
                  maxLength={60}
                  onChange={(e) => {
                    setGroupName(e.target.value);
                    setError(null);
                  }}
                  autoFocus
                />
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.label}>Emblem</span>
              <div className={styles.emblemActions}>
                <button
                  type="button"
                  className={styles.btnGhostSmall}
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={13} />
                  {avatarUrl && !showUrlInput ? "Replace image" : "Upload image"}
                </button>
                <button
                  type="button"
                  className={styles.btnGhostSmall}
                  aria-pressed={showUrlInput}
                  onClick={() => setShowUrlInput((prev) => !prev)}
                >
                  <Link2 size={13} />
                  Image link
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    className={styles.btnGhostSmall}
                    onClick={() => setAvatarUrl("")}
                  >
                    <Trash2 size={13} />
                    Use crest
                  </button>
                )}
              </div>

              {showUrlInput && (
                <input
                  id={groupUrlId}
                  type="url"
                  className={styles.input}
                  placeholder="https://example.com/emblem.png"
                  aria-label="Emblem image URL"
                  value={avatarUrl.startsWith("data:") ? "" : avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                />
              )}

              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleEmblemFile(file);
                  e.target.value = "";
                }}
              />
            </div>

            <div className={styles.field}>
              <div className={styles.labelRow}>
                <span className={styles.label}>Select friends</span>
                <span className={`${styles.friendSub} tabular-nums`}>{selectedIds.length} picked</span>
              </div>

              {selectedFriends.length > 0 && (
                <div className={styles.memberChips} aria-label="Selected members">
                  {selectedFriends.map((f) => (
                    <span key={f.id} className={styles.memberChip}>
                      {f.name || f.username}
                      <button
                        type="button"
                        className={styles.memberChipX}
                        aria-label={`Remove ${f.name || f.username}`}
                        onClick={() => toggleMember(f.id)}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {missingMembers > 0 && (
                <p className={styles.minHint}>
                  Add {missingMembers} more {missingMembers === 1 ? "friend" : "friends"} to make a group.
                </p>
              )}

              {friends.length > 5 && (
                <div className={styles.searchWrap}>
                  <Search size={15} className={styles.searchIcon} />
                  <input
                    type="text"
                    className={`${styles.input} ${styles.searchInput}`}
                    placeholder="Filter friends..."
                    aria-label="Filter friends"
                    value={groupQuery}
                    onChange={(e) => setGroupQuery(e.target.value)}
                  />
                </div>
              )}

              {friends.length === 0 ? (
                <p className={styles.helper}>No friends added yet.</p>
              ) : (
                <div className={styles.friendList}>
                  {filteredGroupFriends.map((f) => {
                    const selected = selectedIds.includes(f.id);
                    return (
                      <motion.button
                        key={f.id}
                        type="button"
                        role="checkbox"
                        aria-checked={selected}
                        whileTap={reducedMotion ? undefined : tapPress}
                        className={
                          selected
                            ? `${styles.friendRow} ${styles.friendRowSelected}`
                            : styles.friendRow
                        }
                        onClick={() => toggleMember(f.id)}
                      >
                        <span className={styles.friendLeft}>
                          {renderAvatar(f)}
                          <span className={styles.friendNames}>
                            <span className={styles.friendDisplay}>
                              {f.name || f.username}
                            </span>
                            <span className={styles.friendSub}>@{f.username}</span>
                          </span>
                        </span>

                        <span
                          className={
                            selected
                              ? `${styles.checkboxBox} ${styles.checkboxBoxChecked}`
                              : styles.checkboxBox
                          }
                          aria-hidden="true"
                        >
                          {selected && <Check size={12} strokeWidth={3} />}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>

            {error && (
              <p className={styles.errorText} role="alert">
                {error}
              </p>
            )}
          </div>

          <div className={styles.footer}>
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
              disabled={!canCreateGroup}
            >
              Create group
            </button>
          </div>
        </form>
      )}
      </motion.div>
    </div>
  );
}
