// The web runtime for Aloft: the persisted preference, its migration from the old Appearance keys, and the code that puts a
// compiled theme on the document. Everything here is plain TypeScript so tests and the provider share one implementation.
import {
  DEFAULT_PREFERENCE,
  compileTheme,
  createAppearanceStore,
  fromWebAccount,
  normalizePreference,
  resolveAxes,
  type AppearancePreference,
  type AppearanceStore,
  type CompileContext,
  type CompiledTheme,
  type ThemeAxes,
} from "@/lib/aloft";
import { ALOFT_SNAPSHOT_KEY, ALOFT_STORAGE_KEY, type AloftSnapshot, type SnapshotVariant } from "@/lib/aloft/boot";

/** What the person's browser asks for. Read from media queries; never stored with the theme. */
export interface BrowserAccess { moreContrast: boolean; reducedMotion: boolean; reducedTransparency: boolean; systemMode: "light" | "dark" }

export const NO_ACCESS: BrowserAccess = { moreContrast: false, reducedMotion: false, reducedTransparency: false, systemMode: "dark" };

/** Keys of the Appearance system that came before Aloft. They are read once to migrate, then kept in step for older readers. */
export const LEGACY_KEYS = { theme: "app_theme", background: "app_background", mode: "app_mode" } as const;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * First visit after Aloft: carry the accent, background and mode the person chose in the old Appearance screen into the new
 * preference. Values that only ever held the schema default ("default", "none", "simple") mean nothing was chosen, so
 * they keep the default theme rather than freezing the account on the old look.
 */
export function migrateLegacyPreference(read: (key: string) => string | null): AppearancePreference {
  const mode = read(LEGACY_KEYS.mode);
  const imported = fromWebAccount({ activeTheme: read(LEGACY_KEYS.theme), activeBackground: read(LEGACY_KEYS.background), appMode: mode });
  const stored = mode === "light" || mode === "dark" ? mode : "system";
  return normalizePreference({ ...DEFAULT_PREFERENCE, mode: stored, overrides: imported.overrides });
}

let singleton: AppearanceStore | null = null;

/** One store per document. The first read is synchronous, so the first frame already wears the person's theme. */
export function getAloftStore(): AppearanceStore {
  if (singleton) return singleton;
  const store = storage();
  if (store && store.getItem(ALOFT_STORAGE_KEY) === null) {
    try {
      const hasLegacy = Object.values(LEGACY_KEYS).some((key) => store.getItem(key) !== null);
      if (hasLegacy) store.setItem(ALOFT_STORAGE_KEY, JSON.stringify(migrateLegacyPreference((key) => store.getItem(key))));
    } catch { /* A storage that refuses writes still gets a working, in-memory theme. */ }
  }
  singleton = createAppearanceStore(store ? { getItem: (key) => store.getItem(key), setItem: (key, value) => store.setItem(key, value) } : undefined, ALOFT_STORAGE_KEY);
  return singleton;
}

/** Test seam: drops the document-wide store so a test can start from storage it controls. */
export function resetAloftStoreForTests() { singleton = null; }

export function resolveMode(preference: AppearancePreference, access: BrowserAccess): "light" | "dark" {
  return preference.mode === "system" ? access.systemMode : preference.mode;
}

export function compileContext(preference: AppearancePreference, access: BrowserAccess, mode: "light" | "dark" = resolveMode(preference, access)): CompileContext {
  const { access: mine } = preference;
  return {
    mode,
    moreContrast: mine.contrast === "more" || access.moreContrast,
    reducedMotion: mine.motion === "reduced" || access.reducedMotion,
    reducedTransparency: mine.transparency === "reduced" || access.reducedTransparency,
    textScale: mine.textScale,
    backdrop: "live",
  };
}

const compiledCache = new Map<string, CompiledTheme>();

/** A theme is pure data in, pure data out, and switching must feel instant, so recent compilations are kept. */
export function compileCached(axes: ThemeAxes, context: CompileContext): CompiledTheme {
  const key = JSON.stringify([axes, context]);
  const hit = compiledCache.get(key);
  if (hit) return hit;
  const theme = compileTheme(axes, context);
  if (compiledCache.size >= 16) compiledCache.delete(compiledCache.keys().next().value!);
  compiledCache.set(key, theme);
  return theme;
}

const appliedKeys = new WeakMap<HTMLElement, Set<string>>();

/** Puts a compiled theme on an element, removing only the variables the previous theme set that this one does not. */
export function applyCompiled(element: HTMLElement, theme: Pick<CompiledTheme, "vars" | "attributes" | "ground" | "polarity">) {
  const previous = appliedKeys.get(element);
  if (previous) for (const key of previous) if (!(key in theme.vars)) element.style.removeProperty(key);
  for (const [key, value] of Object.entries(theme.vars)) element.style.setProperty(key, value);
  appliedKeys.set(element, new Set(Object.keys(theme.vars)));
  for (const [name, value] of Object.entries(theme.attributes)) element.setAttribute(name, value);
  element.style.colorScheme = theme.polarity;
  element.style.backgroundColor = theme.ground;
  element.classList.toggle("dark", theme.polarity === "dark");
}

const variant = (theme: CompiledTheme): SnapshotVariant => ({ vars: theme.vars, attributes: theme.attributes, ground: theme.ground, polarity: theme.polarity });

/** Both modes are stored, so a "system" preference resolves against the scheme of the moment the page opens. */
export function buildSnapshot(preference: AppearancePreference, access: BrowserAccess): AloftSnapshot {
  const axes = resolveAxes(preference);
  return {
    version: 1,
    mode: preference.mode,
    light: variant(compileCached(axes, compileContext(preference, access, "light"))),
    dark: variant(compileCached(axes, compileContext(preference, access, "dark"))),
  };
}

export function writeSnapshot(snapshot: AloftSnapshot) {
  try {
    storage()?.setItem(ALOFT_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch { /* The snapshot only saves a flash on the next visit. */ }
}

/** Keeps the keys older code still reads (focus eye comfort, onboarding) pointing at what Aloft resolved. */
export function mirrorLegacyKeys(axes: ThemeAxes, mode: "light" | "dark", polarityMode: "light" | "dark") {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(LEGACY_KEYS.theme, axes.accentHex);
    store.setItem(LEGACY_KEYS.background, mode === "light" ? axes.groundDay : axes.groundNight);
    store.setItem(LEGACY_KEYS.mode, polarityMode);
  } catch { /* Optional. */ }
}

/** Shows a hex preview of the same inputs without touching the document: what a scoped preview and the tests use. */
export function previewTheme(axes: ThemeAxes, preference: AppearancePreference, access: BrowserAccess, mode?: "light" | "dark") {
  return compileCached(axes, compileContext(preference, access, mode ?? resolveMode(preference, access)));
}
