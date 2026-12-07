"use client";

import React, { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Search, X } from "lucide-react";
import type { ProfileOptionCategory, ProfileStyleOptionMeta } from "@/lib/profile-style";
import { cx } from "./visuals/art";
import st from "./ProfileCustomizationStudio.module.css";

/**
 * Mounts its children only once scrolled near the viewport, so a gallery of
 * fifty live previews costs nothing until the user reaches it.
 */
export function LazyMount({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  // Starts hidden on server and client alike so hydration matches.
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      const id = setTimeout(() => setVisible(true), 0);
      return () => clearTimeout(id);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "240px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  return (
    <span ref={ref} className={className}>
      {visible ? children : null}
    </span>
  );
}

export type GalleryTileSize = "sm" | "md" | "lg" | "wide";

export interface StudioGalleryProps<T extends string> {
  title: string;
  hint?: string;
  items: readonly ProfileStyleOptionMeta<T>[];
  categories?: readonly ProfileOptionCategory[];
  activeId: T;
  onSelect: (id: T) => void;
  renderPreview: (item: ProfileStyleOptionMeta<T>) => ReactNode;
  size?: GalleryTileSize;
  searchable?: boolean;
  /** Ids kept visible regardless of the category filter (e.g. "none"). */
  pinned?: readonly T[];
  toolbar?: ReactNode;
  footer?: ReactNode;
  showDescriptions?: boolean;
}

export function StudioGallery<T extends string>({
  title,
  hint,
  items,
  categories,
  activeId,
  onSelect,
  renderPreview,
  size = "md",
  searchable = true,
  pinned,
  toolbar,
  footer,
  showDescriptions = true,
}: StudioGalleryProps<T>) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const isPinned = pinned?.includes(item.id) ?? false;
      if (q) {
        const hay = `${item.label} ${item.description} ${item.category ?? ""}`.toLowerCase();
        return hay.includes(q);
      }
      if (category === "all") return true;
      return isPinned || item.category === category;
    });
  }, [items, query, category, pinned]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (item.category) map.set(item.category, (map.get(item.category) ?? 0) + 1);
    }
    return map;
  }, [items]);

  const activeLabel = items.find((i) => i.id === activeId)?.label;
  const headingId = `gallery-${title.replace(/\W+/g, "-").toLowerCase()}`;

  return (
    <section className={st.section} aria-labelledby={headingId}>
      <div className={st.sectionHeader}>
        <div className={st.sectionTitleGroup}>
          <h3 className={st.sectionTitle} id={headingId}>
            {title}
          </h3>
          {activeLabel && <span className={st.sectionCurrent}>{activeLabel}</span>}
        </div>
        <span className={st.sectionHint}>{hint ?? `${items.length} options`}</span>
      </div>

      {(searchable || (categories && categories.length > 0) || toolbar) && (
        <div className={st.galleryTools}>
          {searchable && (
            <label className={st.searchBox}>
              <Search size={13} aria-hidden="true" />
              <input
                type="search"
                className={st.searchInput}
                placeholder={`Search ${title.toLowerCase()}`}
                aria-label={`Search ${title.toLowerCase()}`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button type="button" className={st.searchClear} aria-label="Clear search" onClick={() => setQuery("")}>
                  <X size={12} />
                </button>
              )}
            </label>
          )}
          {categories && categories.length > 0 && (
            <div className={st.filterRow} role="group" aria-label={`${title} categories`}>
              <button
                type="button"
                className={cx(st.filterChip, category === "all" && !query && st.filterChipActive)}
                aria-pressed={category === "all" && !query}
                onClick={() => {
                  setCategory("all");
                  setQuery("");
                }}
              >
                All
                <span className={st.filterCount}>{items.length}</span>
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={cx(st.filterChip, category === c.id && !query && st.filterChipActive)}
                  aria-pressed={category === c.id && !query}
                  onClick={() => {
                    setCategory(c.id);
                    setQuery("");
                  }}
                >
                  {c.label}
                  <span className={st.filterCount}>{counts.get(c.id) ?? 0}</span>
                </button>
              ))}
            </div>
          )}
          {toolbar}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className={st.galleryEmpty}>Nothing matches “{query}”.</div>
      ) : (
        <div className={cx(st.gallery, st[`gallery_${size}`])}>
          {filtered.map((item) => {
            const active = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                className={cx(st.tile, active && st.tileActive)}
                aria-pressed={active}
                aria-label={item.description ? `${item.label}: ${item.description}` : item.label}
                title={item.description}
                onClick={() => onSelect(item.id)}
              >
                <LazyMount className={st.tilePreview}>{renderPreview(item)}</LazyMount>
                <span className={st.tileMeta}>
                  <span className={st.tileLabel}>{item.label}</span>
                  {showDescriptions && size !== "sm" && <span className={st.tileDesc}>{item.description}</span>}
                </span>
                {active && (
                  <span className={st.tileCheck} aria-hidden="true">
                    <Check size={11} strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {footer}
    </section>
  );
}

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  hint?: string;
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className={st.segmented} role="radiogroup" aria-label={label}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={opt.hint}
            className={cx(st.segment, active && st.segmentActive)}
            onClick={() => onChange(opt.id)}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
