import { forwardRef, type ButtonHTMLAttributes, type ElementType, type HTMLAttributes, type ReactNode } from "react";
import type { GlyphName } from "./glyphs";
import { Icon } from "./Icon";
import styles from "./primitives.module.css";

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

/* ── Plane ─────────────────────────────────────────────── */

export type PlaneLevel = "plane" | "raised" | "float";
export type PlaneRadius = "xs" | "sm" | "md" | "lg" | "xl" | "full";

export interface PlaneProps extends HTMLAttributes<HTMLElement> {
  level?: PlaneLevel;
  radius?: PlaneRadius;
  as?: ElementType;
  /** When rendered `as="button"`. */
  type?: "button" | "submit" | "reset";
}

const RADIUS_CLASS: Record<PlaneRadius, string> = { xs: styles.rXs, sm: styles.rSm, md: styles.rMd, lg: styles.rLg, xl: styles.rXl, full: styles.rFull };

export const Plane = forwardRef<HTMLElement, PlaneProps>(function Plane({ level = "plane", radius, as, className, ...rest }, ref) {
  const Tag: ElementType = as ?? "div";
  return <Tag ref={ref} className={cx(styles[level], radius && RADIUS_CLASS[radius], className)} {...rest} />;
});

/* ── IconButton ────────────────────────────────────────── */

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: GlyphName;
  label: string;
  size?: "small" | "regular";
  bare?: boolean;
  active?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, size = "regular", bare, active, className, type = "button", title, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      aria-pressed={active === undefined ? undefined : active}
      className={cx(styles.iconButton, size === "small" && styles.iconButtonSmall, bare && styles.iconButtonBare, active && styles.iconButtonActive, className)}
      {...rest}
    >
      <Icon name={icon} size={size === "small" ? 17 : 20} active={active} />
    </button>
  );
});

/* ── Text ──────────────────────────────────────────────── */

export type TextVariant = "title" | "heading" | "subheading" | "body" | "small" | "label" | "caption" | "micro" | "value";
export type TextTone = "ink" | "soft" | "faint" | "ghost" | "accent" | "critical";

export interface TextProps extends HTMLAttributes<HTMLElement> {
  variant?: TextVariant;
  tone?: TextTone;
  as?: ElementType;
}

const VARIANT_CLASS: Record<TextVariant, string> = {
  title: styles.vtitle, heading: styles.vheading, subheading: styles.vsubheading, body: styles.vbody, small: styles.vsmall,
  label: styles.vlabel, caption: styles.vcaption, micro: styles.vmicro, value: styles.vvalue,
};
const TONE_CLASS: Record<TextTone, string> = { ink: styles.tInk, soft: styles.tSoft, faint: styles.tFaint, ghost: styles.tGhost, accent: styles.tAccent, critical: styles.tCritical };

export const Text = forwardRef<HTMLElement, TextProps>(function Text({ variant = "body", tone = "ink", as, className, ...rest }, ref) {
  const Tag: ElementType = as ?? "span";
  return <Tag ref={ref} className={cx(styles.text, VARIANT_CLASS[variant], TONE_CLASS[tone], className)} {...rest} />;
});

/* ── Kbd ───────────────────────────────────────────────── */

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cx(styles.kbd, className)}>{children}</kbd>;
}
