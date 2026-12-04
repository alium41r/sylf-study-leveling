"use client";

// ============================================================================
// CreateGroupModal — form a study group
// ============================================================================
// Name, emblem (generated pixel crest by default, or an uploaded / linked
// image) and a searchable friend picker of companion chips. Uploads are
// downscaled in the browser before they are sent, as before.
// ============================================================================

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Link2, Loader2, Search, Trash2, Upload, X } from "lucide-react";
import { PartyCharacter } from "../focus-party/PartyVisuals";
import { backdropVariants, modalDialogVariants } from "@/lib/motion";
import styles from "./Comms.module.css";
import { PixelCrest, cx } from "./CommsParts";
import type { CommsFriend } from "./MessagesHub";

export interface CreateGroupInput {
  name: string;
  avatarUrl: string | null;
  memberIds: number[];
}

interface CreateGroupModalProps {
  friends: Array<CommsFriend & { hunterRank?: string }>;
  onClose: () => void;
  /** Resolves true when the group was created (the modal then closes itself via the caller). */
  onCreate: (input: CreateGroupInput) => Promise<boolean>;
}

/** Downscale an image file to a webp data URL no larger than maxDim. */
function processImageFile(file: File, callback: (dataUrl: string) => void, maxDim = 400) {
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
        callback(canvas.toDataURL("image/webp", 0.85));
      } else {
        callback(rawUrl);
      }
    };
    img.onerror = () => callback(rawUrl);
    img.src = rawUrl;
  };
  reader.readAsDataURL(file);
}

export function CreateGroupModal({ friends, onClose, onCreate }: CreateGroupModalProps) {
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [showUrl, setShowUrl] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? friends.filter((f) => f.username.toLowerCase().includes(q) || (f.name || "").toLowerCase().includes(q)) : friends;
  }, [friends, query]);

  const toggle = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const canCreate = name.trim().length > 0 && selected.length > 0 && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setBusy(true);
    setFailed(false);
    try {
      const ok = await onCreate({ name: name.trim(), avatarUrl: avatarUrl.trim() || null, memberIds: selected });
      if (!ok) setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div className={cx(styles.root, styles.layer)} style={{ gap: 0 }} variants={backdropVariants} initial="closed" animate="open" exit="closed">
      <div className={styles.backdrop} onClick={onClose} />
      <motion.form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-group-title"
        className={styles.dialog}
        variants={modalDialogVariants}
        initial="closed"
        animate="open"
        exit="closed"
      >
        <div className={styles.dialogBanner}>
          <span className={styles.dialogEmblem}>
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="Group image preview" />
            ) : (
              <PixelCrest seed={`new:${name || "group"}`} size={66} />
            )}
          </span>
          <span style={{ minWidth: 0 }}>
            <span className={styles.eyebrow}>New study group</span>
            <h2 id="create-group-title" className={cx(styles.display, styles.title)} style={{ fontSize: 30 }}>
              {name.trim() || "Create Group"}
            </h2>
          </span>
          <button type="button" onClick={onClose} className={styles.dialogClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className={styles.dialogBody}>
          <label className={styles.field}>
            <span className={styles.eyebrow}>Group name</span>
            <input
              type="text"
              className={cx(styles.input, styles.fieldInput)}
              placeholder="Group Name"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </label>

          <div className={styles.field}>
            <span className={styles.eyebrow}>Emblem</span>
            <div className={styles.emblemRow}>
              <button type="button" className={styles.ghostBtn} onClick={() => fileRef.current?.click()}>
                <Upload size={13} />
                {avatarUrl && !showUrl ? "Replace image" : "Upload image"}
              </button>
              <button type="button" className={styles.ghostBtn} onClick={() => setShowUrl((v) => !v)} aria-pressed={showUrl}>
                <Link2 size={13} />
                Image link
              </button>
              {avatarUrl && (
                <button type="button" className={styles.ghostBtn} onClick={() => setAvatarUrl("")}>
                  <Trash2 size={13} />
                  Use crest
                </button>
              )}
            </div>
            {showUrl && (
              <input
                type="url"
                className={cx(styles.input, styles.fieldInput)}
                placeholder="https://example.com/emblem.png"
                value={avatarUrl.startsWith("data:") ? "" : avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
              />
            )}
            <span className={styles.muted} style={{ fontSize: 12, fontWeight: 600 }}>
              Without an image the group gets its own pixel crest.
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processImageFile(file, setAvatarUrl, 400);
                e.target.value = "";
              }}
            />
          </div>

          <div className={styles.field}>
            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span className={styles.eyebrow}>Select Friends</span>
              <span className={styles.muted} style={{ fontSize: 12, fontWeight: 800 }}>
                {selected.length} picked
              </span>
            </span>
            {friends.length > 6 && (
              <div className={styles.search} style={{ width: "100%" }}>
                <Search size={15} />
                <input
                  type="text"
                  className={styles.input}
                  placeholder="Search friends..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search friends"
                />
              </div>
            )}
            {friends.length === 0 ? (
              <p className={styles.noMatch} style={{ padding: 16 }}>
                No friends added yet.
              </p>
            ) : (
              <div className={styles.pickGrid}>
                {shown.map((f) => {
                  const on = selected.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      className={cx(styles.pickChip, on && styles.pickChipOn)}
                      onClick={() => toggle(f.id)}
                    >
                      <span className={styles.pickPortrait}>
                        <PartyCharacter companion={f.companion} name={f.name || f.username} size={34} label={`${f.username} companion`} />
                      </span>
                      <span className={styles.pickName}>{f.name || f.username}</span>
                      <span className={styles.pickCheck}>{on && <Check size={12} strokeWidth={3} />}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className={styles.dialogFoot}>
          <span className={failed ? styles.errorText : styles.muted} style={{ fontSize: 12, fontWeight: 700 }}>
            {failed ? "Couldn't create the group. Try again." : "You can add or remove members later."}
          </span>
          <button type="submit" className={styles.btnPrimary} disabled={!canCreate}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {busy && <Loader2 size={15} className="animate-spin" />}
              Create Group
            </span>
          </button>
        </div>
      </motion.form>
    </motion.div>
  );
}
