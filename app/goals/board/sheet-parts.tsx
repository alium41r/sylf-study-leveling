"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { Button, Callout } from "@/app/components/aloft/ui";
import { TITLE_MAX } from "./model";
import type { WriteResult } from "./types";
import shared from "./shared.module.css";
import styles from "./sheets.module.css";

/**
 * Ref for the field to focus when a sheet opens, on fine pointers only: on a phone the keyboard would cover the sheet.
 * Deferred a frame because HubSheet opens its dialog in its own effect, after children have mounted.
 */
export function useFineAutofocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const frame = requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);
  return ref;
}

/**
 * Saving and error state of a sheet: `run` closes the sheet on success and shows the message on failure.
 * Give the dialog `close` rather than `onClose`: a close request mid-save would leave the success to close a different sheet.
 */
export function useSubmit(onClose: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<WriteResult<unknown>>) {
    if (saving) return;
    setSaving(true);
    setError(null);
    const result = await action();
    if (result.ok) {
      onClose();
      return;
    }
    setSaving(false);
    setError(result.message);
  }
  const close = () => {
    if (!saving) onClose();
  };
  return { saving, error, setError, run, close };
}

/** The footer every sheet shares: the error line, then the actions (or one primary button). */
export function SheetFooter({ error, children }: { error: string | null; children: ReactNode }) {
  return (
    <div className={styles.footer}>
      {error && (
        <div role="alert" className={styles.status}>
          <Callout tone="critical" title={error} />
        </div>
      )}
      {children}
    </div>
  );
}

export function PrimaryButton({ saving, label, onClick }: { saving: boolean; label: string; onClick: () => void }) {
  return (
    <Button variant="emphasis" className={styles.primary} onClick={onClick} disabled={saving} aria-busy={saving}>
      {saving ? "Saving" : label}
    </Button>
  );
}

function enterKey(action: () => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    action();
  };
}

export function TextInput(props: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  placeholder: string;
  inputRef?: Ref<HTMLInputElement>;
  disabled?: boolean;
  enterKeyHint?: "done" | "enter";
}) {
  const { onChange, onEnter, inputRef, enterKeyHint = "done", ...rest } = props;
  return (
    <input
      {...rest}
      ref={inputRef}
      className={shared.input}
      maxLength={TITLE_MAX}
      autoComplete="off"
      enterKeyHint={enterKeyHint}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={enterKey(onEnter)}
    />
  );
}

/** A labelled title input that submits on Enter. */
export function TitleField({ id, ...rest }: { id: string; value: string; onChange: (value: string) => void; onEnter: () => void; placeholder: string; inputRef: Ref<HTMLInputElement> }) {
  return (
    <div className={styles.section}>
      <label className={styles.label} htmlFor={id}>Title</label>
      <TextInput id={id} {...rest} />
    </div>
  );
}

export function DescriptionField({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <div className={styles.section} data-simple-hide>
      <label className={styles.label} htmlFor={id}>Description (optional)</label>
      <textarea id={id} className={shared.textarea} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

export function DateInput({ id, label, value, min, onChange }: { id?: string; label?: string; value: string; min: string; onChange: (value: string) => void }) {
  return (
    <input
      id={id}
      type="date"
      aria-label={label}
      className={`${shared.input} ${styles.dateInput}`}
      value={value}
      min={min || undefined}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
