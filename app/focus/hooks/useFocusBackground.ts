// ============================================================================
// Focus Background React Hook (Phase 4 & Phase 5B)
// ============================================================================
// Manages catalog fetching, active background resolution, custom library loading,
// image preloading, authenticated server preference persistence with
// latest-write-wins serialization, signed URL refresh lifecycle (with tab-sleep
// and selection-race safety), auth-loss fallback to Classic, and picker dialog visibility.
// ============================================================================
"use client";

import { useState, useEffect, useCallback, useRef, useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import { apiFetch } from "@/lib/api-transport";
import {
  readCachedEntry,
  seedClientCache,
  shareClientRead,
} from "@/lib/client-data-cache";
import {
  FocusBackgroundCatalog,
  FocusBackgroundCategoryClient,
  FocusBackgroundClient,
  fetchFocusBackgroundCatalog,
  preloadFocusImage,
  CANONICAL_CLASSIC_SLUG,
  SYNTHETIC_CLASSIC_CATEGORY,
} from "@/lib/focus-background-client";
import {
  loadStoredPreference,
  saveStoredPreference,
  clearStoredPreference,
  resolveActiveBackground,
  fetchServerPreference,
  fetchSignedUrlRefresh,
  focusPreferenceQueue,
} from "@/lib/focus-background-preference";
import {
  FocusBackgroundSource,
  FocusBackgroundViewport,
  UserFocusBackgroundClient,
  detectBackdropViewport,
  normalizeBackdropViewport,
  normalizeLayoutKey,
  subscribeBackdropViewport,
} from "@/lib/focus-background-types";
import {
  FocusTimerCustomization,
  applyPresetOverride,
  getServerFocusTimerCustomization,
  loadFocusTimerCustomization,
  saveFocusTimerCustomization,
  subscribeFocusTimerCustomization,
} from "@/lib/focus-timer-customization";

/** A backdrop resolved from a key ("classic", "official:<id>", "custom:<id>"). */
export interface ResolvedBackdrop {
  key: string;
  source: FocusBackgroundSource;
  viewport: FocusBackgroundViewport | "any";
  background: FocusBackgroundClient | null;
  category: FocusBackgroundCategoryClient;
  isClassic: boolean;
  layoutKey: string;
}

export interface UseFocusBackgroundReturn {
  catalog: FocusBackgroundCatalog;
  currentViewport: FocusBackgroundViewport;
  isLoadingCatalog: boolean;
  isPreloadingImage: boolean;
  loadError: string | null;
  clearLoadError: () => void;
  onImageDeliveryError: (msg: string) => void;
  syncError: string | null;
  clearSyncError: () => void;

  // Active Environment State
  activeSource: FocusBackgroundSource;
  activeCategory: FocusBackgroundCategoryClient;
  activeBackground: FocusBackgroundClient | null;
  activeCustomBackground: UserFocusBackgroundClient | null;
  customBackgrounds: UserFocusBackgroundClient[];
  isLoadingCustomBackgrounds: boolean;
  customBackgroundQuota: { used: number; max: number } | null;
  customBackgroundsError: string | null;
  isClassic: boolean;
  layoutKey: string;

  // Picker Controls
  isPickerOpen: boolean;
  openPicker: () => void;
  closePicker: () => void;
  togglePicker: () => void;
  selectBackground: (
    categorySlug: string,
    bg: FocusBackgroundClient | null
  ) => Promise<boolean>;
  selectCustomBackground: (
    bg: UserFocusBackgroundClient
  ) => Promise<boolean>;
  refreshCustomBackgrounds: () => Promise<void>;

  // Timer customisation (device-local; System Hub → Backdrops)
  timerCustomization: FocusTimerCustomization;
  updateTimerCustomization: (
    update: (current: FocusTimerCustomization) => FocusTimerCustomization
  ) => void;
  /** Resolves any backdrop key with preset overrides applied; null when it no longer exists. */
  resolveBackdrop: (key: string) => ResolvedBackdrop | null;
}

export function useFocusBackground(): UseFocusBackgroundReturn {
  // Safely read user auth state (graceful fallback in test environments without AuthProvider)
  let user: any = null;
  try {
    const auth = useAuth();
    user = auth?.user ?? null;
  } catch {
    user = null;
  }

  // Reactive browser viewport ("desktop" at 768px+, "mobile" under 768px)
  const currentViewport = useSyncExternalStore(
    subscribeBackdropViewport,
    detectBackdropViewport,
    () => "desktop" as FocusBackgroundViewport
  );
  const currentViewportRef = useRef<FocusBackgroundViewport>(currentViewport);
  useEffect(() => {
    currentViewportRef.current = currentViewport;
  }, [currentViewport]);

  const [catalog, setCatalog] = useState<FocusBackgroundCatalog>({
    categories: [SYNTHETIC_CLASSIC_CATEGORY],
  });
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [isPreloadingImage, setIsPreloadingImage] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  // Active state
  const [activeSource, setActiveSource] = useState<FocusBackgroundSource>("classic");
  const [activeCategory, setActiveCategory] = useState<FocusBackgroundCategoryClient>(SYNTHETIC_CLASSIC_CATEGORY);
  const [activeBackground, setActiveBackground] = useState<FocusBackgroundClient | null>(null);
  const [activeCustomBackground, setActiveCustomBackground] = useState<UserFocusBackgroundClient | null>(null);
  const [customBackgrounds, setCustomBackgrounds] = useState<UserFocusBackgroundClient[]>([]);
  const [isLoadingCustomBackgrounds, setIsLoadingCustomBackgrounds] = useState(false);
  const [customBackgroundQuota, setCustomBackgroundQuota] = useState<{ used: number; max: number } | null>(null);
  const [customBackgroundsError, setCustomBackgroundsError] = useState<string | null>(null);
  const [isClassic, setIsClassic] = useState(true);

  // Synchronous refs for race condition guards & background lifecycle
  const activeSourceRef = useRef<FocusBackgroundSource>("classic");
  const activeCustomBackgroundRef = useRef<UserFocusBackgroundClient | null>(null);
  const signedUrlExpiresAtRef = useRef<string | null>(null);
  const refreshTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const performSignedUrlRefreshRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    activeSourceRef.current = activeSource;
    activeCustomBackgroundRef.current = activeCustomBackground;
  }, [activeSource, activeCustomBackground]);

  const clearLoadError = useCallback(() => {
    setLoadError(null);
  }, []);

  const clearSyncError = useCallback(() => {
    setSyncError(null);
  }, []);

  const onImageDeliveryError = useCallback((msg: string) => {
    setLoadError(msg);
  }, []);

  // Preload and asynchronously decode an image URL into browser cache before replacing active wallpaper
  const preloadImage = useCallback((url: string): Promise<boolean> => {
    return preloadFocusImage(url);
  }, []);

  const userId = user?.id ?? null;

  // Fetch personal custom backgrounds for authenticated user
  const fetchCustomBackgroundsList = useCallback(async () => {
    if (!userId) {
      setCustomBackgrounds([]);
      setCustomBackgroundQuota(null);
      setCustomBackgroundsError(null);
      return;
    }

    setIsLoadingCustomBackgrounds(true);
    setCustomBackgroundsError(null);
    try {
      const res = await apiFetch("/api/user/focus-backgrounds", {
        method: "GET",
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        setCustomBackgrounds(data.backgrounds || []);
        setCustomBackgroundQuota(data.quota ?? null);
      } else {
        throw new Error("Your personal backdrops couldn’t be loaded.");
      }
    } catch (err) {
      setCustomBackgroundsError(err instanceof Error ? err.message : "Your personal backdrops couldn’t be loaded.");
      console.warn("[useFocusBackground] Failed to fetch custom backgrounds:", err);
    } finally {
      setIsLoadingCustomBackgrounds(false);
    }
  }, [userId]);

  // Refresh scheduled timer execution
  const performSignedUrlRefresh = useCallback(async () => {
    if (activeSourceRef.current !== "custom" || !activeCustomBackgroundRef.current) return;
    const viewportAtStart = currentViewportRef.current;

    const res = await fetchSignedUrlRefresh(viewportAtStart);
    if (!res) return;

    // Selection-Race Safety (Correction #4):
    // Apply refresh response ONLY if still on same viewport, custom source, and matching same background ID
    if (
      currentViewportRef.current !== viewportAtStart ||
      activeSourceRef.current !== "custom" ||
      !activeCustomBackgroundRef.current ||
      activeCustomBackgroundRef.current.id !== res.backgroundId
    ) {
      return;
    }

    // Preload replacement signed URL before swapping so no flicker occurs
    const ok = await preloadImage(res.signedUrl);
    if (
      !ok ||
      currentViewportRef.current !== viewportAtStart ||
      activeSourceRef.current !== "custom" ||
      !activeCustomBackgroundRef.current ||
      activeCustomBackgroundRef.current.id !== res.backgroundId
    ) {
      return;
    }

    // Seamlessly swap signedUrl without altering timer or session state
    const updated: UserFocusBackgroundClient = {
      ...activeCustomBackgroundRef.current,
      signedUrl: res.signedUrl,
      signedUrlExpiresAt: res.signedUrlExpiresAt,
    };

    setActiveCustomBackground(updated);
    setActiveBackground({
      ...updated,
      publicUrl: res.signedUrl,
      source: "custom",
    } as any);

    signedUrlExpiresAtRef.current = res.signedUrlExpiresAt;

    // Schedule next refresh 5 minutes before expiration
    if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
    const expiresMs = new Date(res.signedUrlExpiresAt).getTime();
    const delay = Math.max(10_000, expiresMs - Date.now() - 5 * 60 * 1000);
    refreshTimeoutRef.current = setTimeout(() => {
      void performSignedUrlRefreshRef.current();
    }, delay);
  }, [preloadImage]);

  useEffect(() => {
    performSignedUrlRefreshRef.current = performSignedUrlRefresh;
  }, [performSignedUrlRefresh]);

  // Schedule next signed URL refresh
  const scheduleSignedUrlRefresh = useCallback(
    (expiresAtIso: string) => {
      if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
      signedUrlExpiresAtRef.current = expiresAtIso;

      const expiresMs = new Date(expiresAtIso).getTime();
      const delay = Math.max(10_000, expiresMs - Date.now() - 5 * 60 * 1000);
      refreshTimeoutRef.current = setTimeout(performSignedUrlRefresh, delay);
    },
    [performSignedUrlRefresh]
  );

  // 1. Initial Load: Fetch Catalog, Initial Paint from LocalStorage, and Reconcile with Server
  useEffect(() => {
    let isMounted = true;

    async function initCatalogAndPreference() {
      try {
        const loadCatalog = async (): Promise<FocusBackgroundCatalog> => {
          const cached = readCachedEntry<FocusBackgroundCatalog>("/api/focus-backgrounds", {
            ttlMs: 60_000,
            staleMs: 300_000,
          });
          if (cached) {
            if (cached.stale) {
              void shareClientRead("focus-backgrounds:catalog", fetchFocusBackgroundCatalog).then(
                (fresh) => {
                  if (fresh.categories.length > 1 || fresh.categories[0]?.id !== 0) {
                    seedClientCache("/api/focus-backgrounds", fresh, {
                      url: "/api/focus-backgrounds",
                    });
                  }
                  if (isMounted) setCatalog(fresh);
                }
              );
            }
            return cached.data;
          }
          const fresh = await shareClientRead(
            "focus-backgrounds:catalog",
            fetchFocusBackgroundCatalog
          );
          if (fresh.categories.length > 1 || fresh.categories[0]?.id !== 0) {
            seedClientCache("/api/focus-backgrounds", fresh, {
              url: "/api/focus-backgrounds",
            });
          }
          return fresh;
        };

        // Fetch catalog, user custom backdrops, and server preference for currentViewport in parallel
        const [cat, serverPref] = await Promise.all([
          loadCatalog(),
          userId ? fetchServerPreference(currentViewport) : Promise.resolve(null),
          userId ? fetchCustomBackgroundsList() : Promise.resolve(),
        ]);
        if (!isMounted) return;

        setCatalog(cat);

        // Step A: Fast initial paint from local preference when not already superseded by server preference
        const localStored = loadStoredPreference(currentViewport);
        const hasAuthoritativeServerPref = Boolean(userId && serverPref && serverPref.version !== 0);

        if (!hasAuthoritativeServerPref) {
          if (localStored.source === "custom") {
            // Custom Startup (Correction #6):
            // Cached custom preference cannot immediately render private image before server resolution.
            // Keep Classic visual temporarily (zero broken image requests).
            setActiveSource("classic");
            setActiveCategory(SYNTHETIC_CLASSIC_CATEGORY);
            setActiveBackground(null);
            setActiveCustomBackground(null);
            setIsClassic(true);
          } else {
            // Official or Classic
            const resolved = resolveActiveBackground(localStored, cat, currentViewport);
            if (resolved.isClassic || !resolved.background) {
              setActiveSource("classic");
              setActiveCategory(resolved.category);
              setActiveBackground(null);
              setActiveCustomBackground(null);
              setIsClassic(true);
            } else {
              setIsPreloadingImage(true);
              const ok = await preloadImage(resolved.background.publicUrl);
              if (!isMounted) return;
              setIsPreloadingImage(false);

              if (ok) {
                setActiveSource("official");
                setActiveCategory(resolved.category);
                setActiveBackground(resolved.background);
                setActiveCustomBackground(null);
                setIsClassic(false);
              } else {
                clearStoredPreference(currentViewport);
                const classic =
                  cat.categories.find((c) => c.slug === CANONICAL_CLASSIC_SLUG) ||
                  SYNTHETIC_CLASSIC_CATEGORY;
                setActiveSource("classic");
                setActiveCategory(classic);
                setActiveBackground(null);
                setActiveCustomBackground(null);
                setIsClassic(true);
              }
            }
          }
        }

        // Step B: Authenticated Server Preference Reconciliation
        if (userId) {
          if (!isMounted || !serverPref) return;

          if (serverPref.version === 0) {
            // Server preference never initialized: migrate local selection once
            if (localStored.source === "official" && localStored.backgroundId !== null) {
              const matchingBg = cat.categories
                .flatMap((c) => c.backgrounds)
                .find(
                  (b) =>
                    b.id === localStored.backgroundId &&
                    b.isActive &&
                    normalizeBackdropViewport(b.viewport) === currentViewport
                );

              if (matchingBg) {
                focusPreferenceQueue.enqueue(
                  currentViewport === "mobile"
                    ? { source: "official", backgroundId: matchingBg.id, viewport: "mobile" }
                    : { source: "official", backgroundId: matchingBg.id }
                );
              } else {
                focusPreferenceQueue.enqueue(
                  currentViewport === "mobile"
                    ? { source: "classic", backgroundId: null, viewport: "mobile" }
                    : { source: "classic", backgroundId: null }
                );
              }
            } else {
              focusPreferenceQueue.enqueue(
                currentViewport === "mobile"
                  ? { source: "classic", backgroundId: null, viewport: "mobile" }
                  : { source: "classic", backgroundId: null }
              );
            }
          } else {
            // Server preference is authoritative: SERVER ALWAYS WINS
            if (
              serverPref.source === "custom" &&
              serverPref.customBackground?.signedUrl &&
              normalizeBackdropViewport(serverPref.customBackground.viewport) === currentViewport
            ) {
              // Reconcile custom background
              const customBg = serverPref.customBackground;
              const signedUrl = customBg.signedUrl;
              const ok = signedUrl ? await preloadImage(signedUrl) : false;
              if (ok && isMounted) {
                setActiveSource("custom");
                setActiveCategory(SYNTHETIC_CLASSIC_CATEGORY);
                setActiveCustomBackground(customBg);
                setActiveBackground({
                  ...customBg,
                  publicUrl: customBg.signedUrl,
                  source: "custom",
                } as any);
                setIsClassic(false);

                if (customBg.signedUrlExpiresAt) {
                  scheduleSignedUrlRefresh(customBg.signedUrlExpiresAt);
                }

                saveStoredPreference(
                  {
                    source: "custom",
                    categorySlug: "custom",
                    backgroundId: customBg.id,
                  },
                  currentViewport
                );
              } else if (isMounted) {
                // Preload failure or deleted custom: fall back to Classic
                setActiveSource("classic");
                setActiveCategory(SYNTHETIC_CLASSIC_CATEGORY);
                setActiveBackground(null);
                setActiveCustomBackground(null);
                setIsClassic(true);
                saveStoredPreference(
                  {
                    source: "classic",
                    categorySlug: CANONICAL_CLASSIC_SLUG,
                    backgroundId: null,
                  },
                  currentViewport
                );
              }
            } else if (serverPref.source === "official" && serverPref.backgroundId !== null) {
              // Reconcile official background
              const targetBg = cat.categories
                .flatMap((c) => c.backgrounds)
                .find(
                  (b) =>
                    b.id === serverPref.backgroundId &&
                    b.isActive &&
                    normalizeBackdropViewport(b.viewport) === currentViewport
                );
              const targetCat = cat.categories.find((c) => c.slug === serverPref.categorySlug);

              if (targetBg && targetCat) {
                const ok = await preloadImage(targetBg.publicUrl);
                if (ok && isMounted) {
                  setActiveSource("official");
                  setActiveCategory(targetCat);
                  setActiveBackground(targetBg);
                  setActiveCustomBackground(null);
                  setIsClassic(false);
                  saveStoredPreference(
                    {
                      source: "official",
                      categorySlug: serverPref.categorySlug,
                      backgroundId: targetBg.id,
                    },
                    currentViewport
                  );
                }
              } else {
                // Stale or mismatched-viewport official on server: fall back to Classic
                const classicCat =
                  cat.categories.find((c) => c.slug === CANONICAL_CLASSIC_SLUG) ||
                  SYNTHETIC_CLASSIC_CATEGORY;
                setActiveSource("classic");
                setActiveCategory(classicCat);
                setActiveBackground(null);
                setActiveCustomBackground(null);
                setIsClassic(true);
                saveStoredPreference(
                  {
                    source: "classic",
                    categorySlug: CANONICAL_CLASSIC_SLUG,
                    backgroundId: null,
                  },
                  currentViewport
                );
              }
            } else {
              // Server has explicitly selected Classic
              const classicCat =
                cat.categories.find((c) => c.slug === CANONICAL_CLASSIC_SLUG) ||
                SYNTHETIC_CLASSIC_CATEGORY;
              setActiveSource("classic");
              setActiveCategory(classicCat);
              setActiveBackground(null);
              setActiveCustomBackground(null);
              setIsClassic(true);
              saveStoredPreference(
                {
                  source: "classic",
                  categorySlug: CANONICAL_CLASSIC_SLUG,
                  backgroundId: null,
                },
                currentViewport
              );
            }
          }
        }
      } catch (err) {
        console.warn("[useFocusBackground] Catalog/preference initialization error:", err);
      } finally {
        if (isMounted) {
          setIsLoadingCatalog(false);
        }
      }
    }

    initCatalogAndPreference();

    return () => {
      isMounted = false;
      if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
    };
  }, [preloadImage, userId, currentViewport, fetchCustomBackgroundsList, scheduleSignedUrlRefresh]);

  // 2. Handle Sleeping / Background Tabs, Cross-Tab Sync & Connectivity
  useEffect(() => {
    async function handleTabSyncOrOnline() {
      if (activeSourceRef.current === "custom" && activeCustomBackgroundRef.current) {
        const expiresAtIso = signedUrlExpiresAtRef.current;
        if (expiresAtIso) {
          const expiresMs = new Date(expiresAtIso).getTime();
          const now = Date.now();
          if (expiresMs - now <= 5 * 60 * 1000) {
            await performSignedUrlRefresh();
          }
        }
      }

      // Re-fetch authoritative server preference to ensure any settings updates
      // (e.g. Timer Dock Placement, focal point, layout style, display name)
      // saved in Settings or other tabs are immediately applied without requiring page reload.
      if (user) {
        try {
          const vp = currentViewportRef.current;
          const serverPref = await fetchServerPreference(vp);
          if (!serverPref || currentViewportRef.current !== vp) return;

          if (
            serverPref.source === "custom" &&
            serverPref.customBackground &&
            normalizeBackdropViewport(serverPref.customBackground.viewport) === vp
          ) {
            const customBg = serverPref.customBackground;
            const current = activeCustomBackgroundRef.current;
            const hasChanged =
              !current ||
              current.id !== customBg.id ||
              current.timerPosition !== customBg.timerPosition ||
              current.focalX !== customBg.focalX ||
              current.focalY !== customBg.focalY ||
              current.layoutKey !== customBg.layoutKey ||
              current.name !== customBg.name ||
              normalizeBackdropViewport(current.viewport) !== normalizeBackdropViewport(customBg.viewport);

            if (hasChanged) {
              setActiveSource("custom");
              setActiveCategory(SYNTHETIC_CLASSIC_CATEGORY);
              setActiveCustomBackground(customBg);
              setActiveBackground({
                ...customBg,
                publicUrl: customBg.signedUrl,
                source: "custom",
              } as any);
              setIsClassic(false);

              if (customBg.signedUrlExpiresAt) {
                scheduleSignedUrlRefresh(customBg.signedUrlExpiresAt);
              }
            }
          } else if (serverPref.source === "official" && serverPref.backgroundId !== null) {
            const targetBg = catalog.categories
              .flatMap((c) => c.backgrounds)
              .find(
                (b) =>
                  b.id === serverPref.backgroundId &&
                  b.isActive &&
                  normalizeBackdropViewport(b.viewport) === vp
              );
            const targetCat = catalog.categories.find((c) => c.slug === serverPref.categorySlug);
            if (targetBg && targetCat) {
              setActiveSource("official");
              setActiveCategory(targetCat);
              setActiveBackground(targetBg);
              setActiveCustomBackground(null);
              setIsClassic(false);
            }
          } else if (serverPref.source === "classic") {
            const classicCat =
              catalog.categories.find((c) => c.slug === CANONICAL_CLASSIC_SLUG) ||
              SYNTHETIC_CLASSIC_CATEGORY;
            setActiveSource("classic");
            setActiveCategory(classicCat);
            setActiveBackground(null);
            setActiveCustomBackground(null);
            setIsClassic(true);
          }
        } catch (err) {
          console.warn("[useFocusBackground] Failed to sync server preference on tab focus:", err);
        }
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        handleTabSyncOrOnline();
      }
    }

    function onWindowFocus() {
      handleTabSyncOrOnline();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onWindowFocus);
    window.addEventListener("online", handleTabSyncOrOnline);

    // Cross-tab broadcast listener (instant real-time sync across tabs)
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("sylf-focus-background-sync");
        bc.onmessage = (event) => {
          if (
            event.data?.type === "BACKGROUND_UPDATED" ||
            event.data?.type === "BACKGROUND_DELETED"
          ) {
            handleTabSyncOrOnline();
            fetchCustomBackgroundsList();
          }
        };
      } catch {
        bc = null;
      }
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onWindowFocus);
      window.removeEventListener("online", handleTabSyncOrOnline);
      if (bc) {
        bc.close();
      }
    };
  }, [
    user,
    catalog,
    performSignedUrlRefresh,
    scheduleSignedUrlRefresh,
    fetchCustomBackgroundsList,
  ]);

  // 3. Logout / Auth Loss Handling (Correction #7)
  useEffect(() => {
    if (!user && activeSourceRef.current === "custom") {
      // User lost auth while custom background was active: fall back to Classic immediately
      if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
      signedUrlExpiresAtRef.current = null;

      setActiveSource("classic");
      setActiveCategory(SYNTHETIC_CLASSIC_CATEGORY);
      setActiveBackground(null);
      setActiveCustomBackground(null);
      setIsClassic(true);

      saveStoredPreference(
        {
          source: "classic",
          categorySlug: CANONICAL_CLASSIC_SLUG,
          backgroundId: null,
        },
        currentViewportRef.current
      );
    }
  }, [user]);

  // 4. Select Background Handler (Official / Classic)
  const selectBackground = useCallback(
    async (categorySlug: string, bg: FocusBackgroundClient | null): Promise<boolean> => {
      setLoadError(null);
      setSyncError(null);
      const viewport = currentViewportRef.current;

      // Case A: Selecting Classic Sylf (always compatible with both desktop and mobile)
      if (!bg || categorySlug === CANONICAL_CLASSIC_SLUG) {
        if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
        signedUrlExpiresAtRef.current = null;

        const classicCat =
          catalog.categories.find((c) => c.slug === CANONICAL_CLASSIC_SLUG) ||
          SYNTHETIC_CLASSIC_CATEGORY;
        setActiveSource("classic");
        setActiveCategory(classicCat);
        setActiveBackground(null);
        setActiveCustomBackground(null);
        setIsClassic(true);

        saveStoredPreference(
          {
            source: "classic",
            categorySlug: CANONICAL_CLASSIC_SLUG,
            backgroundId: null,
          },
          viewport
        );

        if (user) {
          focusPreferenceQueue
            .enqueue(
              viewport === "mobile"
                ? { source: "classic", backgroundId: null, viewport: "mobile" }
                : { source: "classic", backgroundId: null }
            )
            .then((res) => {
              if (!res.success) {
                setSyncError("Couldn't sync environment preference to server.");
              }
            });
        }
        return true;
      }

      // Enforce strict desktop/mobile viewport matching
      const bgViewport = normalizeBackdropViewport(bg.viewport);
      if (bgViewport !== viewport) {
        setLoadError(
          bgViewport === "mobile"
            ? "Mobile backdrops can only be equipped on a mobile viewport."
            : "Desktop backdrops can only be equipped on a desktop viewport."
        );
        return false;
      }

      if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
      signedUrlExpiresAtRef.current = null;

      // Case B: Selecting Official Background (Preload first)
      setIsPreloadingImage(true);
      const ok = await preloadImage(bg.publicUrl);
      setIsPreloadingImage(false);

      if (!ok) {
        setLoadError(`Unable to load "${bg.name}". Retaining current environment.`);
        return false;
      }

      const targetCat =
        catalog.categories.find((c) => c.slug === categorySlug) || SYNTHETIC_CLASSIC_CATEGORY;
      setActiveSource("official");
      setActiveCategory(targetCat);
      setActiveBackground(bg);
      setActiveCustomBackground(null);
      setIsClassic(false);

      saveStoredPreference(
        {
          source: "official",
          categorySlug,
          backgroundId: bg.id,
        },
        viewport
      );

      if (user) {
        focusPreferenceQueue
          .enqueue(
            viewport === "mobile"
              ? { source: "official", backgroundId: bg.id, viewport: "mobile" }
              : { source: "official", backgroundId: bg.id }
          )
          .then((res) => {
            if (!res.success) {
              setSyncError("Couldn't sync environment preference to server.");
            }
          });
      }

      return true;
    },
    [catalog, preloadImage, user]
  );

  // 5. Select Custom Background Handler (Phase 5B)
  const selectCustomBackground = useCallback(
    async (customBg: UserFocusBackgroundClient): Promise<boolean> => {
      setLoadError(null);
      setSyncError(null);
      const viewport = currentViewportRef.current;

      const bgViewport = normalizeBackdropViewport(customBg.viewport);
      if (bgViewport !== viewport) {
        setLoadError(
          bgViewport === "mobile"
            ? "Mobile backdrops can only be equipped on a mobile viewport."
            : "Desktop backdrops can only be equipped on a desktop viewport."
        );
        return false;
      }

      if (!customBg.signedUrl) {
        setLoadError("Custom background has no valid signed URL.");
        return false;
      }

      setIsPreloadingImage(true);
      const ok = await preloadImage(customBg.signedUrl);
      setIsPreloadingImage(false);

      if (!ok) {
        setLoadError(`Unable to load "${customBg.name}". Retaining current environment.`);
        return false;
      }

      if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);

      setActiveSource("custom");
      setActiveCategory(SYNTHETIC_CLASSIC_CATEGORY);
      setActiveCustomBackground(customBg);
      setActiveBackground({
        ...customBg,
        publicUrl: customBg.signedUrl,
        source: "custom",
      } as any);
      setIsClassic(false);

      if (customBg.signedUrlExpiresAt) {
        scheduleSignedUrlRefresh(customBg.signedUrlExpiresAt);
      }

      saveStoredPreference(
        {
          source: "custom",
          categorySlug: "custom",
          backgroundId: customBg.id,
        },
        viewport
      );

      if (user) {
        focusPreferenceQueue
          .enqueue(
            viewport === "mobile"
              ? { source: "custom", backgroundId: customBg.id, viewport: "mobile" }
              : { source: "custom", backgroundId: customBg.id }
          )
          .then((res) => {
            if (!res.success) {
              setSyncError("Couldn't sync environment preference to server.");
            }
          });
      }

      return true;
    },
    [preloadImage, scheduleSignedUrlRefresh, user]
  );

  // 6. Hotkey: Alt+B Listener (ignoring input/textarea/contenteditable)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.altKey && (e.key === "b" || e.key === "B")) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        setIsPickerOpen((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const openPicker = useCallback(() => {
    if (user) {
      fetchCustomBackgroundsList();
    }
    setIsPickerOpen(true);
  }, [user, fetchCustomBackgroundsList]);

  const closePicker = useCallback(() => {
    setIsPickerOpen(false);
  }, []);

  const togglePicker = useCallback(() => {
    setIsPickerOpen((prev) => {
      if (!prev && user) {
        fetchCustomBackgroundsList();
      }
      return !prev;
    });
  }, [user, fetchCustomBackgroundsList]);

  // ─── Timer customisation & preset overrides ─────────────────────────
  const timerCustomization = useSyncExternalStore(
    subscribeFocusTimerCustomization,
    loadFocusTimerCustomization,
    getServerFocusTimerCustomization
  );
  const updateTimerCustomization = useCallback(
    (update: (current: FocusTimerCustomization) => FocusTimerCustomization) => {
      saveFocusTimerCustomization(update(loadFocusTimerCustomization()));
    },
    []
  );

  const resolveBackdrop = useCallback(
    (key: string): ResolvedBackdrop | null => {
      const classicCategory =
        catalog.categories.find((c) => c.slug === CANONICAL_CLASSIC_SLUG) ||
        SYNTHETIC_CLASSIC_CATEGORY;
      if (key === "classic") {
        const composition = applyPresetOverride(
          { layoutKey: classicCategory.layoutKey },
          timerCustomization.presets.classic
        );
        return {
          key,
          source: "classic",
          viewport: "any",
          background: null,
          category: classicCategory,
          isClassic: true,
          layoutKey: composition.layoutKey,
        };
      }
      const [kind, rawId] = key.split(":");
      const id = Number(rawId);
      if (!Number.isSafeInteger(id) || id <= 0) return null;
      if (kind === "official") {
        for (const category of catalog.categories) {
          const background = category.backgrounds.find((bg) => bg.id === id);
          if (!background || !background.isActive || !background.publicUrl) continue;
          const composition = applyPresetOverride(
            {
              layoutKey: category.layoutKey,
              position: background.timerPosition,
              focalX: background.focalX,
              focalY: background.focalY,
            },
            timerCustomization.presets[key]
          );
          return {
            key,
            source: "official",
            viewport: normalizeBackdropViewport(background.viewport),
            background: {
              ...background,
              timerPosition: composition.position,
              focalX: composition.focalX,
              focalY: composition.focalY,
            },
            category,
            isClassic: false,
            layoutKey: composition.layoutKey,
          };
        }
        return null;
      }
      if (kind === "custom") {
        const custom = customBackgrounds.find((bg) => bg.id === id);
        if (!custom || !custom.signedUrl) return null;
        return {
          key,
          source: "custom",
          viewport: normalizeBackdropViewport(custom.viewport),
          background: {
            ...custom,
            categoryId: 0,
            storagePath: "",
            sortOrder: 0,
            isActive: true,
            focalX: custom.focalX ?? 0.5,
            focalY: custom.focalY ?? 0.5,
            publicUrl: custom.signedUrl,
            source: "custom",
          } as FocusBackgroundClient,
          category: classicCategory,
          isClassic: false,
          layoutKey: normalizeLayoutKey(custom.layoutKey),
        };
      }
      return null;
    },
    [catalog, customBackgrounds, timerCustomization.presets]
  );

  const activePresetKey =
    activeSource === "official" && activeBackground
      ? `official:${activeBackground.id}`
      : activeSource === "classic"
        ? "classic"
        : null;
  const activePresetOverride = activePresetKey
    ? timerCustomization.presets[activePresetKey]
    : undefined;
  const effectiveBackground = useMemo(() => {
    if (!activeBackground || activeSource !== "official" || !activePresetOverride)
      return activeBackground;
    const composition = applyPresetOverride(
      {
        layoutKey: activeCategory.layoutKey,
        position: activeBackground.timerPosition,
        focalX: activeBackground.focalX,
        focalY: activeBackground.focalY,
      },
      activePresetOverride
    );
    return {
      ...activeBackground,
      timerPosition: composition.position,
      focalX: composition.focalX,
      focalY: composition.focalY,
    };
  }, [activeBackground, activeSource, activeCategory.layoutKey, activePresetOverride]);

  return {
    catalog,
    currentViewport,
    isLoadingCatalog,
    isPreloadingImage,
    loadError,
    clearLoadError,
    onImageDeliveryError,
    syncError,
    clearSyncError,

    activeSource,
    activeCategory,
    activeBackground: effectiveBackground,
    activeCustomBackground,
    customBackgrounds,
    isLoadingCustomBackgrounds,
    customBackgroundQuota,
    customBackgroundsError,
    isClassic,
    // There is one timer framing; stored layout keys are normalised to it.
    layoutKey: normalizeLayoutKey(
      activeSource === "custom" ? activeCustomBackground?.layoutKey : activeCategory.layoutKey
    ),

    isPickerOpen,
    openPicker,
    closePicker,
    togglePicker,
    selectBackground,
    selectCustomBackground,
    refreshCustomBackgrounds: fetchCustomBackgroundsList,

    timerCustomization,
    updateTimerCustomization,
    resolveBackdrop,
  };
}
