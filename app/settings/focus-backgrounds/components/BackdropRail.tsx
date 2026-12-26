"use client";

/* eslint-disable @next/next/no-img-element -- Official assets and expiring signed URLs use the existing direct image delivery flow. */
import { useEffect, useRef } from "react";
import { Check, Image as ImageIcon, Monitor, Plus, Search, Shuffle, Smartphone, Timer } from "lucide-react";
import Link from "next/link";
import { ChipGroup, IconButton, Segmented } from "@/app/components/aloft/ui";
import type { FocusBackgroundViewport } from "@/lib/focus-background-types";
import { HubEmpty, HubSkeleton, HubState, Ring } from "../../components/hub";
import type { BackdropChoice } from "./backdropModel";
import styles from "./Backdrops.module.css";

export type RailTab = "discover" | "library";

interface Quota {
  used: number;
  max: number;
}

/** Thumbnails in a snapping filmstrip, with Discover / Yours tabs, search and shuffle. */
export function BackdropRail({
  tab,
  onTab,
  railViewport,
  currentViewport,
  simple = false,
  onRailViewport,
  items,
  previewKey,
  activeKey,
  onPick,
  onShuffle,
  query,
  onQuery,
  searching,
  onSearching,
  categories,
  category,
  onCategory,
  signedIn,
  quota,
  libraryError,
  libraryLoading,
  onRetry,
  onUpload,
  onClearFilters,
}: {
  tab: RailTab;
  onTab: (tab: RailTab) => void;
  railViewport: FocusBackgroundViewport;
  currentViewport: FocusBackgroundViewport;
  simple?: boolean;
  onRailViewport: (viewport: FocusBackgroundViewport) => void;
  items: BackdropChoice[];
  previewKey: string;
  activeKey: string;
  onPick: (key: string) => void;
  onShuffle: () => void;
  query: string;
  onQuery: (value: string) => void;
  searching: boolean;
  onSearching: (value: boolean) => void;
  categories: { slug: string; name: string }[];
  category: string;
  onCategory: (slug: string) => void;
  signedIn: boolean;
  quota: Quota | null | undefined;
  libraryError: string | null | undefined;
  libraryLoading: boolean;
  onRetry: () => void;
  onUpload: () => void;
  onClearFilters: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // Keep the browsed thumbnail in view without moving the page.
  useEffect(() => {
    const container = strip.current;
    const selected = container?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!container || !selected || typeof container.scrollTo !== "function") return;
    if (container.scrollWidth <= container.clientWidth) return;
    container.scrollTo({ left: selected.offsetLeft - (container.clientWidth - selected.offsetWidth) / 2 });
  }, [previewKey, tab]);

  const full = quota ? quota.used >= quota.max : false;
  const showCategories = tab === "discover" && categories.length > 1;
  const body = (() => {
    if (tab === "library" && !signedIn)
      return (
        <HubEmpty
          icon={<ImageIcon size={26} />}
          title="Sign in"
          action={
            <Link href="/login" className={styles.linkButton}>
              Sign in
            </Link>
          }
        />
      );
    if (tab === "library" && libraryError)
      return (
        <HubState title="Your library is unavailable" onRetry={onRetry}>
          {libraryError}
        </HubState>
      );
    if (tab === "library" && libraryLoading) return <HubSkeleton variant="list" />;
    if (items.length === 0 && (tab === "discover" || query))
      return (
        <HubEmpty
          icon={<ImageIcon size={26} />}
          title="No matching backdrops"
          action={
            <button type="button" className={styles.linkButton} onClick={onClearFilters}>
              Clear filters
            </button>
          }
        />
      );
    return (
      <div
        ref={strip}
        className={`${styles.rail} ${railViewport === "mobile" ? styles.railMobile : ""}`}
        data-rail-viewport={railViewport}
        role="group"
        aria-label="Backdrops"
      >
        {tab === "library" && (
          <button
            type="button"
            className={`${styles.thumb} ${styles.upload}`}
            aria-label="Add backdrop"
            disabled={!quota || full}
            onClick={onUpload}
          >
            <span className={styles.thumbArt}>
              <Ring
                value={quota?.used ?? 0}
                max={quota?.max ?? 1}
                size={52}
                stroke={7}
                label={quota ? `${quota.used} of ${quota.max} backdrops` : "Backdrop storage"}
              >
                <Plus size={18} aria-hidden="true" />
              </Ring>
              {quota && (
                <small>
                  {full ? "Full" : `${quota.used}/${quota.max}`}
                </small>
              )}
            </span>
            <span className={styles.caption}>
              {railViewport === "mobile" ? "Add mobile" : "Add"}
            </span>
          </button>
        )}
        {items.map((item) => {
          const isEquippedHere =
            item.key === activeKey &&
            (item.source === "classic"
              ? railViewport === currentViewport
              : item.viewport === currentViewport);
          return (
            <button
              key={item.key}
              type="button"
              className={styles.thumb}
              aria-label={`Preview ${item.name}`}
              aria-pressed={item.key === previewKey}
              title={item.name}
              onClick={() => onPick(item.key)}
            >
              <span className={`${styles.thumbArt} ${item.url ? "" : styles.classic}`}>
                {item.url ? (
                  <img
                    src={item.url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    style={{ objectPosition: `${item.focalX * 100}% ${item.focalY * 100}%` }}
                    onError={(event) => {
                      event.currentTarget.style.visibility = "hidden";
                    }}
                  />
                ) : item.source === "classic" ? (
                  <>
                    <span className={styles.aura} aria-hidden="true" />
                    <Timer size={22} aria-hidden="true" />
                  </>
                ) : (
                  <ImageIcon size={22} aria-hidden="true" />
                )}
                {isEquippedHere && (
                  <i className={styles.check}>
                    <Check size={12} aria-hidden="true" />
                  </i>
                )}
              </span>
              <span className={styles.caption}>{item.name}</span>
            </button>
          );
        })}
      </div>
    );
  })();

  return (
    <section className={styles.railSection} aria-label="Gallery">
      <div className={styles.railHead}>
        <div className={styles.railControls}>
          <Segmented<RailTab>
            label="Source"
            value={tab}
            options={[
              { value: "discover", label: "Discover" },
              { value: "library", label: "Yours" },
            ]}
            onChange={onTab}
          />
          <Segmented<FocusBackgroundViewport>
            label="Viewport"
            value={railViewport}
            options={[
              { value: "desktop", label: "Desktop", icon: <Monitor size={14} aria-hidden="true" /> },
              { value: "mobile", label: "Mobile", icon: <Smartphone size={14} aria-hidden="true" /> },
            ]}
            onChange={onRailViewport}
          />
        </div>
        <div className={styles.railTools}>
          <IconButton className={styles.tap} label="Search" icon={<Search />} aria-pressed={searching} onClick={() => onSearching(!searching)} />
          {!simple && <IconButton className={styles.tap} label="Shuffle" icon={<Shuffle />} onClick={onShuffle} />}
        </div>
      </div>
      {railViewport !== currentViewport && (
        <p className={styles.viewportNote} role="note">
          {railViewport === "mobile"
            ? "Viewing mobile backdrops — you can add or edit them here, and equip them on a mobile viewport."
            : "Viewing desktop backdrops — you can add or edit them here, and equip them on a desktop viewport."}
        </p>
      )}
      {searching && (
        <input
          className={styles.search}
          type="search"
          aria-label="Search backdrops"
          placeholder="Search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      )}
      {showCategories && (
        <div className={styles.chipScroll}>
          <ChipGroup
            label="Categories"
            value={category}
            options={[{ value: "all", label: "All" }, ...categories.map((group) => ({ value: group.slug, label: group.name }))]}
            onChange={onCategory}
          />
        </div>
      )}
      {body}
    </section>
  );
}
