"use client";

import { useState, useSyncExternalStore } from "react";
import { Pencil, RotateCcw, SlidersHorizontal, Trash2, Wand2, X } from "lucide-react";
import { Button, IconButton } from "@/app/components/aloft/ui";
import { useAuth } from "@/app/components/AuthProvider";
import { useFocusBackground } from "@/app/focus/hooks/useFocusBackground";
import { CANONICAL_CLASSIC_SLUG } from "@/lib/focus-background-client";
import type { UserFocusBackgroundClient } from "@/lib/focus-background-types";
import {
  DEFAULT_FOCUS_TIMER_CUSTOMIZATION,
  defaultSurfaceSettings,
  resolveTimerPlacement,
  withPresetOverride,
  withSurfaceSettings,
  type TimerAlign,
  type TimerHeight,
  type TimerSurface,
  type TimerSurfaceSettings,
} from "@/lib/focus-timer-customization";
import { HubPage, HubSheet, HubSkeleton } from "../../components/hub";
import { BackdropEditor, broadcastBackdropChange } from "./BackdropEditor";
import { BackdropRail, type RailTab } from "./BackdropRail";
import { BackdropStage } from "./BackdropStage";
import { PresetEditor, type PresetEditorTarget } from "./PresetEditor";
import { TimerAdjust } from "./TimerAdjust";
import { buildBackdropLists } from "./backdropModel";
import styles from "./Backdrops.module.css";

const subscribeHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const DESKTOP = "(min-width: 1024px)";
const subscribeDesktop = (onChange: () => void) => {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const desktopSnapshot = () => typeof window.matchMedia === "function" && window.matchMedia(DESKTOP).matches;

export function FocusBackgroundsSettingsScreen() {
  const { user } = useAuth();
  const environment = useFocusBackground();
  // The Focus Room's backdrop button links here with #timer-layout-room.
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const desktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, () => false);
  const [chosenSurface, setChosenSurface] = useState<TimerSurface | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [tab, setTab] = useState<RailTab>("discover");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [placing, setPlacing] = useState(true);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [editor, setEditor] = useState<"upload" | UserFocusBackgroundClient | null>(null);
  const [deleting, setDeleting] = useState<UserFocusBackgroundClient | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [presetEditing, setPresetEditing] = useState<PresetEditorTarget | null>(null);

  const surface: TimerSurface = chosenSurface ?? (hash === "#timer-layout-room" ? "room" : "solo");
  const customization = environment.timerCustomization ?? DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
  const settings = customization[surface];
  const { classic, official, personal, choices, activeKey } = buildBackdropLists(environment, customization);
  const active = choices.find((item) => item.key === activeKey) ?? classic;
  const roomOwn =
    surface === "room" && settings.backdrop !== "same" ? choices.find((item) => item.key === settings.backdrop) : undefined;
  const surfaceKey = (roomOwn ?? active).key;
  const preview = choices.find((item) => item.key === previewKey) ?? roomOwn ?? active;
  const placement = resolveTimerPlacement(settings, {
    layoutKey: preview.layout,
    position: preview.position,
    focalX: preview.focalX,
  });

  const follows = settings.align === "backdrop" && settings.height === "backdrop";
  const update = (patch: Partial<TimerSurfaceSettings>) =>
    environment.updateTimerCustomization?.((current) => withSurfaceSettings(current, surface, patch));
  const reset = () =>
    environment.updateTimerCustomization?.((current) => ({ ...current, [surface]: defaultSurfaceSettings(surface) }));
  const place = (align: TimerAlign, height: TimerHeight) => update({ align, height });
  const savePreset = (key: string, name: string, override: Parameters<typeof withPresetOverride>[2]) => {
    environment.updateTimerCustomization?.((current) => withPresetOverride(current, key, override));
    setNotice(override ? `${name} customised` : `${name} restored`);
  };

  const groups = environment.catalog.categories.filter((group) => group.backgrounds.length > 0);
  const needle = query.trim().toLowerCase();
  const items = (tab === "library" ? personal : [classic, ...official]).filter(
    (item) =>
      (tab !== "discover" || category === "all" || item.categorySlug === category) &&
      `${item.name} ${item.category}`.toLowerCase().includes(needle)
  );
  const quota = environment.customBackgroundQuota;
  const pending = environment.isPreloadingImage || isDeleting;
  const imageFailed = Boolean(preview.url && brokenUrl === preview.url);
  const isCurrent = preview.key === surfaceKey;

  const apply = async () => {
    if (pending) return;
    setNotice("");
    if (surface === "room") {
      update({ backdrop: preview.key });
      setNotice(`${preview.name} active`);
      return;
    }
    const success =
      preview.source === "custom" && preview.custom
        ? await environment.selectCustomBackground(preview.custom)
        : await environment.selectBackground(preview.categorySlug, preview.official ?? null);
    if (success) setNotice(`${preview.name} active`);
  };
  const remove = async () => {
    if (!deleting || isDeleting) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      const response = await fetch(`/api/user/focus-backgrounds/${deleting.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "This backdrop couldn’t be deleted.");
      if (environment.activeSource === "custom" && environment.activeCustomBackground?.id === deleting.id)
        await environment.selectBackground(CANONICAL_CLASSIC_SLUG, null);
      broadcastBackdropChange("BACKGROUND_DELETED", deleting.id);
      await environment.refreshCustomBackgrounds();
      if (previewKey === `custom:${deleting.id}`) setPreviewKey(null);
      setNotice(`${deleting.name} removed`);
      setDeleting(null);
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "Connection lost. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };
  const pick = (key: string) => {
    setPreviewKey(key);
    setNotice("");
    environment.clearLoadError();
  };
  const shuffle = () => {
    const pool = items.filter((item) => item.key !== preview.key && (item.source === "classic" || item.url));
    if (pool.length === 0) return;
    pick(pool[Math.floor(Math.random() * pool.length)].key);
  };
  const changeTab = (next: RailTab) => {
    setTab(next);
    setQuery("");
    setCategory("all");
  };
  const customise = () => {
    if (!preview.original) return;
    setMoreOpen(false);
    setPresetEditing({
      key: preview.key,
      name: preview.name,
      url: imageFailed ? null : preview.url,
      original: preview.original,
      current: { layoutKey: preview.layout, position: preview.position, focalX: preview.focalX, focalY: preview.focalY },
      customised: Boolean(preview.customised),
    });
  };

  const adjust = (
    <TimerAdjust surface={surface} settings={settings} roomOwnKey={preview.key} onChange={update} onReset={reset} />
  );
  const error = environment.loadError || environment.syncError;

  return (
    <HubPage title="Backdrops">
      {error && (
        <p className={styles.notice} role="alert">
          {error}
        </p>
      )}
      {environment.isLoadingCatalog ? (
        <HubSkeleton variant="hero" />
      ) : (
        <div id="timer-layout" className={styles.root}>
          <span id="timer-layout-room" className={styles.anchor} aria-hidden="true" />
          <div className={`${styles.workbench} ${desktop && adjustOpen ? styles.withPanel : ""}`}>
            <BackdropStage
              preview={preview}
              surface={surface}
              onSurface={(next) => {
                setChosenSurface(next);
                setPreviewKey(null);
              }}
              placement={placement}
              imageFailed={imageFailed}
              onImageError={() => setBrokenUrl(preview.url)}
              placing={placing}
              onPlacing={setPlacing}
              onPlace={place}
              auto={follows}
              adjustOpen={adjustOpen}
              onAdjust={() => setAdjustOpen((open) => !open)}
              onMore={() => setMoreOpen(true)}
              isCurrent={isCurrent}
              pending={pending}
              loading={environment.isPreloadingImage}
              onUse={() => {
                void apply();
              }}
              onReload={() => {
                void environment.refreshCustomBackgrounds();
              }}
              reloading={environment.isLoadingCustomBackgrounds}
            />
            {desktop && adjustOpen && (
              <aside className={styles.panel} aria-label="Adjust">
                <div className={styles.panelHead}>
                  <h2>Adjust</h2>
                  <IconButton className={styles.tap} label="Close Adjust" icon={<X />} onClick={() => setAdjustOpen(false)} />
                </div>
                {adjust}
              </aside>
            )}
          </div>
          <BackdropRail
            tab={tab}
            onTab={changeTab}
            items={items}
            previewKey={preview.key}
            activeKey={activeKey}
            onPick={pick}
            onShuffle={shuffle}
            query={query}
            onQuery={setQuery}
            searching={searching}
            onSearching={setSearching}
            categories={groups.map((group) => ({ slug: group.slug, name: group.name }))}
            category={category}
            onCategory={setCategory}
            signedIn={Boolean(user)}
            quota={quota}
            libraryError={environment.customBackgroundsError}
            libraryLoading={environment.isLoadingCustomBackgrounds}
            onRetry={() => {
              void environment.refreshCustomBackgrounds();
            }}
            onUpload={() => setEditor("upload")}
            onClearFilters={() => {
              setQuery("");
              setCategory("all");
            }}
          />
        </div>
      )}
      <p role="status" className="sr-only">
        {notice}
      </p>

      <HubSheet open={!desktop && adjustOpen} onClose={() => setAdjustOpen(false)} title="Adjust">
        {adjust}
      </HubSheet>

      <HubSheet open={moreOpen} onClose={() => setMoreOpen(false)} title={preview.name}>
        <div className={styles.options}>
          {preview.custom && (
            <>
              <Button
                icon={<Pencil />}
                aria-label={`Edit ${preview.name}`}
                disabled={pending}
                onClick={() => {
                  setMoreOpen(false);
                  setEditor(preview.custom!);
                }}
              >
                Edit
              </Button>
              <Button
                icon={<Trash2 />}
                aria-label={`Delete ${preview.name}`}
                disabled={pending}
                onClick={() => {
                  setMoreOpen(false);
                  setDeleteError("");
                  setDeleting(preview.custom!);
                }}
              >
                Delete
              </Button>
            </>
          )}
          <Button
            icon={<Wand2 />}
            aria-label="Follow backdrop placement"
            aria-pressed={follows}
            onClick={() => {
              update({ align: "backdrop", height: "backdrop" });
              setMoreOpen(false);
            }}
          >
            Auto
          </Button>
          {preview.original && (
            <>
              <Button icon={<SlidersHorizontal />} disabled={pending} data-testid="customise-preset-btn" onClick={customise}>
                Customise
              </Button>
              {preview.customised && (
                <Button
                  icon={<RotateCcw />}
                  onClick={() => {
                    savePreset(preview.key, preview.name, null);
                    setMoreOpen(false);
                  }}
                >
                  Restore original
                </Button>
              )}
            </>
          )}
        </div>
      </HubSheet>

      {editor && (
        <BackdropEditor
          key={editor === "upload" ? "upload" : editor.id}
          background={editor === "upload" ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={async (id) => {
            await environment.refreshCustomBackgrounds();
            changeTab("library");
            setPreviewKey(`custom:${id}`);
          }}
        />
      )}
      {presetEditing && (
        <PresetEditor
          key={presetEditing.key}
          preset={presetEditing}
          onClose={() => setPresetEditing(null)}
          onSave={(override) => savePreset(presetEditing.key, presetEditing.name, override)}
        />
      )}
      <HubSheet
        open={Boolean(deleting)}
        onClose={() => {
          if (!isDeleting) setDeleting(null);
        }}
        title="Delete backdrop?"
        footer={
          <>
            <Button disabled={isDeleting} onClick={() => setDeleting(null)}>
              Keep backdrop
            </Button>
            <Button
              variant="solid"
              disabled={isDeleting}
              onClick={() => {
                void remove();
              }}
            >
              {isDeleting ? "Deleting…" : "Delete backdrop"}
            </Button>
          </>
        }
      >
        {deleting && (
          <div className={styles.deleteContent}>
            <p>“{deleting.name}” will be permanently removed.</p>
            {environment.activeSource === "custom" && environment.activeCustomBackground?.id === deleting.id && (
              <p>Your timer will return to Classic Sylf.</p>
            )}
            {deleteError && (
              <p role="alert" className={styles.notice}>
                {deleteError}
              </p>
            )}
          </div>
        )}
      </HubSheet>
    </HubPage>
  );
}

export default FocusBackgroundsSettingsScreen;
