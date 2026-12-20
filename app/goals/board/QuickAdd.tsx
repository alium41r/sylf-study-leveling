"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";
import { IconButton } from "@/app/components/aloft/ui";
import { TITLE_MAX } from "./model";
import type { QuickAddProps } from "./types";
import shared from "./shared.module.css";
import styles from "./QuickAdd.module.css";

export function QuickAdd({ placeholder, label, disabledReason, onAdd, onMore }: QuickAddProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const composing = useRef(false);

  const hasText = text.trim() !== "";

  if (disabledReason) return <p className={styles.reason}>{disabledReason}</p>;

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const title = text.trim();
    if (!title || sending.current || composing.current) return;
    sending.current = true;
    setError(null);
    setText("");
    inputRef.current?.focus();
    try {
      const result = await onAdd(title);
      if (!result.ok) {
        // Do not overwrite a title the user has already started typing.
        setText((current) => (current === "" ? title : current));
        setError(result.message);
      }
    } finally {
      sending.current = false;
      inputRef.current?.focus();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
  };

  return (
    <div className={styles.wrap}>
      <form className={styles.form} onSubmit={submit}>
        <input
          ref={inputRef}
          className={shared.input}
          type="text"
          value={text}
          placeholder={placeholder}
          aria-label={label}
          maxLength={TITLE_MAX}
          enterKeyHint="done"
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; }}
        />
        {hasText ? (
          <IconButton type="submit" label="Add" icon={<Plus size={18} aria-hidden="true" />} className={`${styles.btn} ${styles.submit}`} />
        ) : (
          <IconButton label="More options" icon={<SlidersHorizontal size={18} aria-hidden="true" />} onClick={onMore} className={styles.btn} />
        )}
      </form>
      <p className={styles.error} role="status">{error ?? ""}</p>
    </div>
  );
}
