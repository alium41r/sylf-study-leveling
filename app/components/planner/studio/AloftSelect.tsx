"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import s from "./StudioPlanner.module.css";

export interface AloftSelectOption<T extends string> {
  value: T;
  label: string;
  detail?: string;
  icon?: ReactNode;
}

/**
 * Aloft-consistent popover dropdown replacing native `<select>` controls.
 * Reads theme tokens (`--aloft-radius-control`, `--aloft-line`, `--aloft-accent-wash`)
 * and automatically adapts to a viewport-safe bottom sheet on narrow mobile screens
 * so menus never clip off the left or right edge.
 */
export function AloftSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  icon,
  variant = "chip",
  align = "left",
  disabled = false,
}: {
  label: string;
  value: T;
  options: AloftSelectOption<T>[];
  onChange: (value: T) => void;
  icon?: ReactNode;
  variant?: "chip" | "field";
  align?: "left" | "right";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const active = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggleOpen = () => {
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next && typeof window !== "undefined") {
        setMobileSheet(window.innerWidth <= 640);
      }
      return next;
    });
  };

  return (
    <div
      ref={rootRef}
      className={variant === "field" ? s.selectRootFull : s.selectRoot}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={variant === "field" ? s.selectFieldTrigger : s.selectChipTrigger}
        data-open={open}
        onClick={toggleOpen}
      >
        {active?.icon ?? icon}
        <span className={s.selectTriggerLabel}>{active?.label ?? label}</span>
        <ChevronDown size={13} className={s.selectChevron} />
      </button>

      {open && !disabled && (
        <>
          {mobileSheet && (
            <button
              type="button"
              aria-label={`Close ${label}`}
              className={s.selectSheetScrim}
              onClick={() => setOpen(false)}
            />
          )}
          <div
            role="listbox"
            aria-label={label}
            className={mobileSheet ? s.selectSheet : s.selectMenu}
            data-align={align}
          >
            {mobileSheet && (
              <div className={s.selectSheetHead}>
                <strong>{label}</strong>
                <button
                  type="button"
                  className={s.iconBtn}
                  aria-label={`Close ${label}`}
                  onClick={() => setOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
            )}
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={s.selectOption}
                  data-selected={selected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  {opt.icon && <span className={s.selectOptionIcon}>{opt.icon}</span>}
                  <span className={s.selectOptionText}>
                    <strong>{opt.label}</strong>
                    {opt.detail && <small>{opt.detail}</small>}
                  </span>
                  {selected && <Check size={13} className={s.selectCheck} />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
