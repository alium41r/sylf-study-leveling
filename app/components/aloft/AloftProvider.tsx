"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type CSSProperties, type ElementType, type ReactNode } from "react";
import { DEFAULT_PREFERENCE, normalizeAxes, resolveAxes, type AppearanceSnapshot, type AppearanceStore, type CompiledTheme, type Polarity, type ThemeAxes } from "@/lib/aloft";
import { LiquidGlass } from "./LiquidGlass";
import { NO_ACCESS, applyCompiled, buildSnapshot, compileCached, compileContext, getAloftStore, mirrorLegacyKeys, resolveMode, writeSnapshot, type BrowserAccess } from "./runtime";

interface AloftValue {
  store: AppearanceStore;
  snapshot: AppearanceSnapshot;
  /** The axes the whole app wears. Gesture previews never reach it. */
  axes: ThemeAxes;
  /** The mode in effect: the person's choice, or the browser's scheme when they follow the system. */
  mode: Polarity;
  access: BrowserAccess;
  theme: CompiledTheme;
}

const AloftContext = createContext<AloftValue | null>(null);

const QUERIES = {
  dark: "(prefers-color-scheme: dark)",
  contrast: "(prefers-contrast: more)",
  motion: "(prefers-reduced-motion: reduce)",
  transparency: "(prefers-reduced-transparency: reduce)",
} as const;

const matches = (query: string) => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;

function subscribeAccess(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
  const lists = Object.values(QUERIES).map((query) => window.matchMedia(query));
  lists.forEach((list) => list.addEventListener("change", onChange));
  return () => lists.forEach((list) => list.removeEventListener("change", onChange));
}

const accessKey = () => [matches(QUERIES.dark), matches(QUERIES.contrast), matches(QUERIES.motion), matches(QUERIES.transparency)].map(Number).join("");
const serverAccessKey = () => "1000";

const SERVER_SNAPSHOT: AppearanceSnapshot = {
  preference: DEFAULT_PREFERENCE,
  preview: null,
  canUndo: false,
  canRedo: false,
};
const getServerSnapshot = () => SERVER_SNAPSHOT;
const subscribeNoop = () => () => undefined;
const getHydratedClient = () => true;
const getHydratedServer = () => false;

/** What the browser asks for, as a stable object: it changes identity only when a media query flips. */
export function useBrowserAccess(): BrowserAccess {
  const key = useSyncExternalStore(subscribeAccess, accessKey, serverAccessKey);
  return useMemo<BrowserAccess>(() => ({ systemMode: key[0] === "1" ? "dark" : "light", moreContrast: key[1] === "1", reducedMotion: key[2] === "1", reducedTransparency: key[3] === "1" }), [key]);
}

export function AloftProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => getAloftStore(), []);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot);
  const access = useBrowserAccess();
  const { preference } = snapshot;
  const axes = useMemo(() => resolveAxes(preference), [preference]);
  const mode = resolveMode(preference, access);
  const theme = useMemo(() => compileCached(axes, compileContext(preference, access, mode)), [axes, preference, access, mode]);
  const first = useRef(true);

  useLayoutEffect(() => {
    const root = document.documentElement;
    // The theme eases in; the very first application is the boot script's, so there is nothing to ease from.
    const ease = !first.current && !theme.reducedMotion;
    first.current = false;
    if (ease) root.classList.add("aloft-switching");
    else root.classList.remove("aloft-switching");
    applyCompiled(root, theme);
    mirrorLegacyKeys(axes, mode, theme.polarity);
    const themeColorMetas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    themeColorMetas.forEach((meta) => meta.setAttribute("content", theme.ground));
    const timer = ease ? window.setTimeout(() => root.classList.remove("aloft-switching"), 320) : undefined;
    return () => {
      if (timer) window.clearTimeout(timer);
      root.classList.remove("aloft-switching");
    };
  }, [theme, axes, mode]);

  // The snapshot is what the next visit's boot script paints, so it follows the committed preference (never a gesture).
  useEffect(() => {
    const id = window.setTimeout(() => writeSnapshot(buildSnapshot(preference, access)), 120);
    return () => window.clearTimeout(id);
  }, [preference, access]);

  // Another tab changed the theme: follow it.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === "sylf.aloft.web.v1" || event.key === null) store.reload(); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [store]);

  useEffect(() => () => store.flush(), [store]);

  const value = useMemo<AloftValue>(() => ({ store, snapshot, axes, mode, access, theme }), [store, snapshot, axes, mode, access, theme]);
  return (
    <AloftContext.Provider value={value}>
      {children}
      <LiquidGlass glass={theme.glass} motion={axes.motion} intensity={axes.intensity} reduced={theme.reducedMotion} />
    </AloftContext.Provider>
  );
}

export function useAloft(): AloftValue {
  const value = useContext(AloftContext);
  if (!value) throw new Error("useAloft needs an <AloftProvider>.");
  return value;
}

/** Like useAloft, for code that may render outside the provider (isolated tests, embedded previews). */
export function useOptionalAloft(): AloftValue | null {
  return useContext(AloftContext);
}

export function useAloftStore(): AppearanceStore {
  return useAloft().store;
}

/** True once the browser has taken over from the server render, so a screen can show stored values without a mismatch. */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribeNoop, getHydratedClient, getHydratedServer);
}

interface ScopeProps {
  axes: ThemeAxes;
  /** Defaults to the mode the app is in. */
  mode?: Polarity;
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  [key: `aria-${string}`]: string | undefined;
}

/**
 * A subtree that wears another theme. A real preview: the same engine, the same tokens and the same stylesheet rules as the
 * app, only resolved from different axes. Accessibility settings still apply, so a preview never out-animates the person.
 */
export function ThemeScope({ axes, mode, as: Tag = "div", className, style, children, ...rest }: ScopeProps) {
  const { snapshot, access, mode: appMode } = useAloft();
  const { preference } = snapshot;
  const resolved = mode ?? appMode;
  const theme = useMemo(() => compileCached(axes, compileContext(preference, access, resolved)), [axes, preference, access, resolved]);
  const attributes = useMemo(() => Object.fromEntries(Object.entries(theme.attributes).filter(([name]) => name !== "data-app-background")), [theme]);
  const scopeStyle = { ...theme.vars, background: theme.ground, color: theme.vars["--text-primary"], colorScheme: theme.polarity, ...style } as CSSProperties;
  return <Tag className={`aloft-scope${className ? ` ${className}` : ""}`} style={scopeStyle} {...attributes} {...rest}>{children}</Tag>;
}

/** The axes the Studio shows: the committed theme with any gesture in progress laid over it. */
export function useLiveAxes(): ThemeAxes {
  const { snapshot, axes } = useAloft();
  return useMemo(() => (snapshot.preview ? normalizeAxes(snapshot.preview, axes) : axes), [axes, snapshot.preview]);
}

export { NO_ACCESS };
