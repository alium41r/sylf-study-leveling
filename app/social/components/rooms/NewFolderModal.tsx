"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import styles from "./RoomsModals.module.css";

export interface RoomsDialogProps {
  open?: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Shared native `<dialog>` shell using `showModal()`, `closedby="any"` with
 * pointer bounding-rect backdrop dismiss fallback, and clean `returnValue` reset.
 */
export function RoomsDialog({
  open = true,
  onClose,
  labelledBy,
  className,
  children,
}: RoomsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownBackdropRef = useRef(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    el.setAttribute("closedby", "any");

    if (open) {
      if (!el.open && typeof el.showModal === "function") {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
      el.returnValue = "";
    }
  }, [open]);

  const handleClose = () => {
    const el = dialogRef.current;
    if (el) el.returnValue = "";
    onClose();
  };

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    onClose();
  };

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement> | React.MouseEvent<HTMLDialogElement>) => {
    const el = dialogRef.current;
    if (!el || e.target !== el) return false;
    if (e.clientX === 0 && e.clientY === 0) return false;
    const rect = el.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      className={className ? `${styles.dialog} ${className}` : styles.dialog}
      onClose={handleClose}
      onCancel={handleCancel}
      onPointerDown={(e) => {
        pointerDownBackdropRef.current = isOutsideDialog(e);
      }}
      onClick={(e) => {
        if (pointerDownBackdropRef.current && isOutsideDialog(e)) {
          onClose();
        }
        pointerDownBackdropRef.current = false;
      }}
    >
      <div className={styles.panel}>{children}</div>
    </dialog>
  );
}

export interface NewFolderModalProps {
  open?: boolean;
  mode?: "create" | "rename";
  initialName?: string;
  onClose: () => void;
  onSubmit: (name: string) => void | Promise<void | boolean>;
}

export function NewFolderModal({
  open = true,
  mode,
  initialName = "",
  onClose,
  onSubmit,
}: NewFolderModalProps) {
  const titleId = useId();
  const resolvedMode = mode ?? (initialName ? "rename" : "create");

  return (
    <RoomsDialog open={open} onClose={onClose} labelledBy={titleId}>
      <NewFolderForm
        key={`${String(open)}:${resolvedMode}:${initialName}`}
        titleId={titleId}
        resolvedMode={resolvedMode}
        initialName={initialName}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    </RoomsDialog>
  );
}

function NewFolderForm({
  titleId,
  resolvedMode,
  initialName,
  onClose,
  onSubmit,
}: {
  titleId: string;
  resolvedMode: "create" | "rename";
  initialName: string;
  onClose: () => void;
  onSubmit: (name: string) => void | Promise<void | boolean>;
}) {
  const inputId = useId();
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();
  const canSubmit = trimmed.length > 0 && !busy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    try {
      const res = await onSubmit(trimmed);
      if (res !== false) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          {resolvedMode === "rename" ? "Rename folder" : "New folder"}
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

      <div className={styles.body}>
        <div className={styles.field}>
          <label htmlFor={inputId} className={styles.label}>
            Name
          </label>
          <input
            id={inputId}
            type="text"
            className={styles.input}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>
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
          disabled={!canSubmit}
        >
          {resolvedMode === "rename" ? "Save" : "Create folder"}
        </button>
      </div>
    </form>
  );
}
