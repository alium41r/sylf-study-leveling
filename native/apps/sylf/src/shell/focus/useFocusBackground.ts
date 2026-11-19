import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FocusBackground, UserFocusBackground } from "@sylf/backend";
import { focusPreferencesStore, useFocusPreferences } from "./preferences";
import { BUILTIN_SCENE_MAP, type BuiltinSceneId } from "./scenes/catalog";
import { useLiveBackend, useOptionalResource } from "../backend";
import { pickImages } from "../files/pick";

export interface ResolvedBackdropMedia {
  kind: "classic" | "scene" | "image";
  title: string;
  sceneId?: BuiltinSceneId;
  imageUri?: string;
  focalX: number;
  focalY: number;
}

const backdropMemoryCache = new Map<string, string>();
let lastKnownUserId: number | null = null;

export function clearFocusBackdropCache() {
  backdropMemoryCache.clear();
}

export function useBackgroundCatalog() {
  const backend = useLiveBackend();
  const resource = useMemo(
    () =>
      backend?.resources.resource({
        key: "focus-backgrounds",
        ttlMs: 30 * 60_000,
        load: (signal) => backend.reads.focus.backgrounds(signal),
      }) ?? null,
    [backend]
  );
  return useOptionalResource(resource)?.data ?? null;
}

export function useUserBackgrounds() {
  const backend = useLiveBackend();
  const resource = useMemo(
    () =>
      backend?.resources.resource({
        key: "user-focus-backgrounds",
        tags: ["focus-background"],
        ttlMs: 5 * 60_000,
        load: (signal) => backend.reads.focus.customBackgrounds(signal),
      }) ?? null,
    [backend]
  );
  return useOptionalResource(resource)?.data ?? null;
}

export function useBackgroundPreference() {
  const backend = useLiveBackend();
  const resource = useMemo(
    () =>
      backend?.resources.resource({
        key: "focus-background-preference",
        tags: ["focus-background"],
        ttlMs: 5 * 60_000,
        load: (signal) => backend.reads.focus.backgroundPreference(signal),
      }) ?? null,
    [backend]
  );
  return useOptionalResource(resource)?.data ?? null;
}

export function useFocusBackground() {
  const backend = useLiveBackend();
  const prefs = useFocusPreferences();
  const catalog = useBackgroundCatalog();
  const userLibrary = useUserBackgrounds();
  const serverPreference = useBackgroundPreference();
  const [imageError, setImageError] = useState(false);

  const authUserId = backend?.auth.getSnapshot().userId ?? null;
  if (lastKnownUserId !== null && lastKnownUserId !== authUserId) {
    clearFocusBackdropCache();
  }
  lastKnownUserId = authUserId;

  useEffect(() => {
    focusPreferencesStore.setAccountId(authUserId);
  }, [authUserId]);

  const flatOfficial = useMemo(
    () => catalog?.categories.flatMap((category) => category.backgrounds) ?? [],
    [catalog]
  );

  const chosenOfficial: FocusBackground | null = useMemo(() => {
    if (prefs.backdrop.source !== "official" || typeof prefs.backdrop.id !== "number") return null;
    return flatOfficial.find((b) => b.id === prefs.backdrop.id) ?? null;
  }, [flatOfficial, prefs.backdrop.id, prefs.backdrop.source]);

  const chosenCustom: UserFocusBackground | null = useMemo(() => {
    if (prefs.backdrop.source !== "custom" || typeof prefs.backdrop.id !== "number") return null;
    return userLibrary?.backgrounds.find((b) => b.id === prefs.backdrop.id) ?? null;
  }, [prefs.backdrop.id, prefs.backdrop.source, userLibrary?.backgrounds]);

  const proxyPath = useMemo(() => {
    if (!backend) return null;
    if (prefs.backdrop.source === "official" && typeof prefs.backdrop.id === "number") {
      return backend.reads.focus.imageProxyPath("official", prefs.backdrop.id);
    }
    if (prefs.backdrop.source === "custom" && typeof prefs.backdrop.id === "number") {
      return backend.reads.focus.imageProxyPath("custom", prefs.backdrop.id);
    }
    return null;
  }, [backend, prefs.backdrop.id, prefs.backdrop.source]);

  const [fetchedImageUri, setFetchedImageUri] = useState<string | null>(() => {
    if (!proxyPath) return null;
    const cacheKey = `${authUserId ?? "anon"}:${proxyPath}`;
    return backdropMemoryCache.get(cacheKey) ?? null;
  });

  const activePathRef = useRef<string | null>(null);

  useEffect(() => {
    activePathRef.current = proxyPath;
    setImageError(false);

    if (!backend || !proxyPath) {
      setFetchedImageUri(null);
      return;
    }

    const cacheKey = `${authUserId ?? "anon"}:${proxyPath}`;
    const cached = backdropMemoryCache.get(cacheKey);
    if (cached) {
      setFetchedImageUri(cached);
      return;
    }

    const controller = new AbortController();
    let active = true;

    void backend.client
      .fetch(proxyPath, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("image fetch failed");
        const blob = await response.blob();
        const dataUri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("read failed")));
          reader.onerror = () => reject(new Error("read failed"));
          reader.readAsDataURL(blob);
        });
        if (!active || activePathRef.current !== proxyPath) return;
        backdropMemoryCache.set(cacheKey, dataUri);
        setFetchedImageUri(dataUri);
      })
      .catch(() => {
        if (!active || activePathRef.current !== proxyPath) return;
        setImageError(true);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authUserId, backend, proxyPath]);

  const media: ResolvedBackdropMedia = useMemo(() => {
    const { backdrop } = prefs;
    if (backdrop.source === "local" && backdrop.localUri) {
      return {
        kind: "image",
        title: backdrop.localName ?? "Device photo",
        imageUri: backdrop.localUri,
        focalX: backdrop.focalX,
        focalY: backdrop.focalY,
      };
    }

    if (backdrop.source === "scene" && typeof backdrop.id === "string" && BUILTIN_SCENE_MAP.has(backdrop.id as BuiltinSceneId)) {
      const meta = BUILTIN_SCENE_MAP.get(backdrop.id as BuiltinSceneId)!;
      return {
        kind: "scene",
        title: meta.title,
        sceneId: meta.id,
        focalX: backdrop.focalX,
        focalY: backdrop.focalY,
      };
    }

    if ((backdrop.source === "official" || backdrop.source === "custom") && !imageError && fetchedImageUri) {
      const meta = backdrop.source === "custom" ? chosenCustom : chosenOfficial;
      return {
        kind: "image",
        title: meta?.name ?? "Backdrop",
        imageUri: fetchedImageUri,
        focalX: meta?.focalX ?? backdrop.focalX,
        focalY: meta?.focalY ?? backdrop.focalY,
      };
    }

    return {
      kind: "classic",
      title: "Aloft ground",
      focalX: 50,
      focalY: 50,
    };
  }, [chosenCustom, chosenOfficial, fetchedImageUri, imageError, prefs]);

  const selectClassic = useCallback(async () => {
    focusPreferencesStore.setBackdrop({ source: "classic", id: null });
    if (backend) {
      await backend.reads.focus.choosePreference({ source: "classic", backgroundId: null }).catch(() => undefined);
      backend.resources.invalidate("focus-background");
    }
  }, [backend]);

  const selectScene = useCallback((sceneId: BuiltinSceneId) => {
    focusPreferencesStore.setBackdrop({ source: "scene", id: sceneId });
  }, []);

  const selectOfficial = useCallback(
    async (backgroundId: number) => {
      focusPreferencesStore.setBackdrop({ source: "official", id: backgroundId });
      if (backend) {
        await backend.reads.focus.choosePreference({ source: "official", backgroundId }).catch(() => undefined);
        backend.resources.invalidate("focus-background");
      }
    },
    [backend]
  );

  const selectCustom = useCallback(
    async (background: UserFocusBackground) => {
      focusPreferencesStore.setBackdrop({
        source: "custom",
        id: background.id,
        focalX: background.focalX,
        focalY: background.focalY,
      });
      if (backend) {
        await backend.reads.focus.choosePreference({ source: "custom", backgroundId: background.id }).catch(() => undefined);
        backend.resources.invalidate("focus-background");
      }
    },
    [backend]
  );

  const uploadCustom = useCallback(
    async (input: { name: string; focalX: number; focalY: number; timerPosition: string }) => {
      if (!backend) return { ok: false as const, error: "Sign in to upload backdrops." };
      const picked = await pickImages(1);
      const file = picked[0];
      if (!file) return { ok: false as const, cancelled: true as const };
      try {
        const res = await backend.reads.focus.uploadCustomBackground({
          file,
          name: input.name,
          focalX: input.focalX,
          focalY: input.focalY,
          timerPosition: input.timerPosition,
        });
        backend.resources.invalidate("user-focus-backgrounds");
        await selectCustom(res.background);
        return { ok: true as const, background: res.background };
      } catch (err) {
        return { ok: false as const, error: err instanceof Error ? err.message : "Upload failed" };
      }
    },
    [backend, selectCustom]
  );

  const deleteCustom = useCallback(
    async (id: number) => {
      if (!backend) return;
      await backend.reads.focus.deleteCustomBackground(id);
      if (prefs.backdrop.source === "custom" && prefs.backdrop.id === id) {
        await selectClassic();
      }
      backend.resources.invalidate("user-focus-backgrounds");
      backend.resources.invalidate("focus-background");
    },
    [backend, prefs.backdrop.id, prefs.backdrop.source, selectClassic]
  );

  return {
    media,
    catalog,
    flatOfficial,
    userLibrary,
    chosenOfficial,
    chosenCustom,
    serverPreference,
    imageError,
    selectClassic,
    selectScene,
    selectOfficial,
    selectCustom,
    uploadCustom,
    deleteCustom,
  };
}
