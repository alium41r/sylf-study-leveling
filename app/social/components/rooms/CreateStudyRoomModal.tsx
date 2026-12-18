"use client";

import React, { useCallback, useId, useState } from "react";
import { Flame, X } from "lucide-react";
import type { ServerCategory, ServerChannel, StudyServer } from "@/lib/social-rooms";
import { MotionRoomsDialog } from "./ServerModal";
import { useSocialRooms } from "./SocialRoomsContext";
import styles from "./RoomsModals.module.css";

export const STUDY_ROOMS_CATEGORY_NAME = "Study rooms";
export const DEFAULT_STUDY_ROOM_NAME = "Study room";
const MAX_ROOM_NAME = 40;

/** Study rooms are focus (and legacy voice) channels. */
export function isStudyRoomChannel(channel: Pick<ServerChannel, "kind">): boolean {
  return channel.kind === "focus" || channel.kind === "voice";
}

/** Category a new study room should land in when none is chosen. */
export function findStudyRoomsCategory(server: StudyServer): ServerCategory | null {
  const named = server.categories.find(
    (c) => c.name.trim().toLowerCase() === STUDY_ROOMS_CATEGORY_NAME.toLowerCase()
  );
  if (named) return named;
  return server.categories.find((c) => c.channels.some(isStudyRoomChannel)) ?? null;
}

/**
 * Returns a creator that adds a focus channel to a server, placing it in the
 * given category, or in the "Study rooms" category (created on demand).
 */
export function useStudyRoomCreator() {
  const { addServerChannel, addServerCategory, openServerChannelView } = useSocialRooms();
  return useCallback(
    async (server: StudyServer, name: string, categoryId?: string | null): Promise<boolean> => {
      const channel: ServerChannel = {
        id: `ch-room-${Date.now().toString(36)}`,
        name: name.trim() || DEFAULT_STUDY_ROOM_NAME,
        kind: "focus",
        icon: "focus",
      };
      const target =
        (categoryId ? server.categories.find((c) => c.id === categoryId) : null) ??
        findStudyRoomsCategory(server);
      if (target) {
        // The server may assign its own channel id.
        const createdId = await addServerChannel(server.id, target.id, channel);
        if (!createdId) return false;
        openServerChannelView(server.id, createdId);
        return true;
      }
      addServerCategory(server.id, {
        id: `cat-${Date.now().toString(36)}`,
        name: STUDY_ROOMS_CATEGORY_NAME,
        channels: [channel],
      });
      openServerChannelView(server.id, channel.id);
      return true;
    },
    [addServerChannel, addServerCategory, openServerChannelView]
  );
}

export interface CreateStudyRoomModalProps {
  open?: boolean;
  server: StudyServer;
  /** Category the "+" was pressed on; omit to use "Study rooms". */
  categoryId?: string | null;
  onClose: () => void;
}

export function CreateStudyRoomModal({
  open = true,
  server,
  categoryId,
  onClose,
}: CreateStudyRoomModalProps) {
  const titleId = useId();
  return (
    <MotionRoomsDialog open={open} onClose={onClose} labelledBy={titleId} className={styles.dialogMd}>
      <CreateStudyRoomBody
        key={open ? "open" : "closed"}
        titleId={titleId}
        server={server}
        categoryId={categoryId}
        onClose={onClose}
      />
    </MotionRoomsDialog>
  );
}

function CreateStudyRoomBody({
  titleId,
  server,
  categoryId,
  onClose,
}: {
  titleId: string;
  server: StudyServer;
  categoryId?: string | null;
  onClose: () => void;
}) {
  const inputId = useId();
  const createRoom = useStudyRoomCreator();
  const [name, setName] = useState(DEFAULT_STUDY_ROOM_NAME);
  const [chosenCategory, setChosenCategory] = useState<string>(
    categoryId ?? findStudyRoomsCategory(server)?.id ?? ""
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await createRoom(server, name, chosenCategory || null);
      if (ok) onClose();
      else setError("Couldn't create the room. Check your connection and try again.");
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't create the room.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          New study room
        </h2>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <div className={styles.body}>
        <p className={styles.helper} data-simple-text="secondary">
          Members can drop into a study room any time and see who else is studying.
        </p>
        <div className={styles.field}>
          <label htmlFor={inputId} className={styles.label}>
            Room name
          </label>
          <div className={styles.roomNameWrap}>
            <Flame size={16} aria-hidden="true" className={styles.roomNameIcon} />
            <input
              id={inputId}
              type="text"
              className={`${styles.input} ${styles.roomNameInput}`}
              value={name}
              maxLength={MAX_ROOM_NAME}
              onChange={(e) => setName(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              autoFocus
            />
          </div>
        </div>

        {server.categories.length > 1 && (
          // Super Simple keeps the default category; the room can be moved later.
          <div className={styles.field} data-simple-hide>
            <span className={styles.label}>Category</span>
            <div className={styles.chipRow} role="radiogroup" aria-label="Category">
              {server.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="radio"
                  aria-checked={chosenCategory === cat.id}
                  className={`${styles.pickChip} ${chosenCategory === cat.id ? styles.pickChipOn : ""}`}
                  onClick={() => setChosenCategory(cat.id)}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {error && (
          <p className={styles.errorText} role="alert">
            {error}
          </p>
        )}
      </div>

      <div className={styles.footer}>
        <button type="button" className={styles.btnSecondary} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className={styles.btnPrimary} disabled={!name.trim() || busy}>
          Create room
        </button>
      </div>
    </form>
  );
}
