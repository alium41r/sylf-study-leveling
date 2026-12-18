"use client";

import React, { useId, useState } from "react";
import { Trash2, X } from "lucide-react";
import { MotionRoomsDialog } from "@/app/social/components/rooms/ServerModal";
import styles from "@/app/social/components/rooms/RoomsModals.module.css";

const MAX_ROOM_NAME = 40;

export interface RenameStudyRoomDialogProps {
  open: boolean;
  currentName: string;
  onSubmit: (name: string) => void | Promise<unknown>;
  onClose: () => void;
}

/** Small Aloft dialog (bottom sheet on mobile) to rename a study room. */
export function RenameStudyRoomDialog({ open, currentName, onSubmit, onClose }: RenameStudyRoomDialogProps) {
  const titleId = useId();
  return (
    <MotionRoomsDialog open={open} onClose={onClose} labelledBy={titleId} className={styles.dialogSm}>
      <RenameBody
        key={open ? "open" : "closed"}
        titleId={titleId}
        currentName={currentName}
        onSubmit={onSubmit}
        onClose={onClose}
      />
    </MotionRoomsDialog>
  );
}

function RenameBody({
  titleId,
  currentName,
  onSubmit,
  onClose,
}: Omit<RenameStudyRoomDialogProps, "open"> & { titleId: string }) {
  const inputId = useId();
  const [name, setName] = useState(currentName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next = name.trim();
    if (!next) {
      setError("Give the room a name.");
      return;
    }
    if (next === currentName) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(next);
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't rename the room.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          Rename room
        </h2>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      <div className={`${styles.body} ${styles.manageBody}`}>
        <div className={styles.field}>
          <label htmlFor={inputId} className={styles.label}>
            Room name
          </label>
          <input
            id={inputId}
            type="text"
            className={`${styles.input} ${styles.manageInput}`}
            value={name}
            maxLength={MAX_ROOM_NAME}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            onFocus={(e) => e.currentTarget.select()}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${inputId}-err` : undefined}
            autoComplete="off"
            autoFocus
          />
        </div>
        {error && (
          <p id={`${inputId}-err`} className={styles.errorText} role="alert">
            {error}
          </p>
        )}
      </div>
      <div className={`${styles.footer} ${styles.manageFooter}`}>
        <button type="button" className={`${styles.btnSecondary} ${styles.manageBtn}`} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className={`${styles.btnPrimary} ${styles.manageBtn}`} disabled={busy}>
          Save
        </button>
      </div>
    </form>
  );
}

export interface DeleteStudyRoomDialogProps {
  open: boolean;
  roomName: string;
  onConfirm: () => void | Promise<unknown>;
  onClose: () => void;
}

/** Destructive confirmation for deleting a study room. */
export function DeleteStudyRoomDialog({ open, roomName, onConfirm, onClose }: DeleteStudyRoomDialogProps) {
  const titleId = useId();
  return (
    <MotionRoomsDialog open={open} onClose={onClose} labelledBy={titleId} className={styles.dialogSm}>
      <DeleteBody
        key={open ? "open" : "closed"}
        titleId={titleId}
        roomName={roomName}
        onConfirm={onConfirm}
        onClose={onClose}
      />
    </MotionRoomsDialog>
  );
}

function DeleteBody({
  titleId,
  roomName,
  onConfirm,
  onClose,
}: Omit<DeleteStudyRoomDialogProps, "open"> & { titleId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't delete the room.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void confirm(e)}>
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          Delete room?
        </h2>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      <div className={`${styles.body} ${styles.manageBody}`}>
        <p className={styles.helper}>
          <strong>{roomName}</strong> and its chat will be removed for everyone. This can&apos;t be undone.
        </p>
        {error && (
          <p className={styles.errorText} role="alert">
            {error}
          </p>
        )}
      </div>
      <div className={`${styles.footer} ${styles.manageFooter}`}>
        <button
          type="button"
          className={`${styles.btnSecondary} ${styles.manageBtn}`}
          onClick={onClose}
          autoFocus
        >
          Cancel
        </button>
        <button type="submit" className={`${styles.btnPrimary} ${styles.btnCritical} ${styles.manageBtn}`} disabled={busy}>
          <Trash2 size={15} aria-hidden="true" />
          Delete room
        </button>
      </div>
    </form>
  );
}
