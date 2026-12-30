"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { clearPixelCreations } from "@/lib/pixel-creations-client";
import {
  clearClientCache,
  getClientCacheOwner,
  readCachedEntry,
  readCachedJSON,
  seedClientCache,
  setClientCacheOwner,
} from "@/lib/client-data-cache";
import { resolveApiUrl, fetchWithTimeout } from "@/lib/api-transport";

// ─── Types ───────────────────────────────────────────────────

export interface UserStats {
  id: number;
  email: string;
  username: string;
  name: string | null;
  scholarId?: string | null;
  verificationStatus?: "UNVERIFIED" | "VERIFIED";
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
  activeAvatar?: string;
  activeFrame?: string;
  activeTitle?: string;
  activeAura?: string;
  activeNameColor?: string;
  activeTheme?: string;
  activeBackground?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  characterConfig?: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  socialLinks?: any;
  hunterRank: string;
  level: number;
  currentXP: number;
  xpToNextLevel: number;
  hp: number;
  maxHp: number;
  effectiveMaxHp?: number;
  streakDays: number;
  totalStudyMinutes: number;
  totalStudySeconds?: number;
  todayStudyMinutes?: number;
  todayStudySeconds?: number;
  completedTodaySeconds?: number;
  activeSessionStartedAt?: string | null;
  activeSessionState?: "RUNNING" | "PAUSED" | null;
  activeSessionRunningSince?: string | null;
  activeSessionId?: number | null;
  activeSessionSubjectId?: number | null;
  activeSessionSubjectName?: string | null;
  activeSessionQuestId?: number | null;
  activeSessionStudySeconds?: number;
  sylph: number;
  hasCompletedOnboarding: boolean;
  isAdmin?: boolean;
  /** Whether Resources is open to this account: shown in the rail only when "approved". */
  resources?: "approved" | "pending" | "requested" | "revoked" | "off";
  /** Administrators only: students waiting for Resources. */
  resourceRequests?: number;
  hasPassword?: boolean;
  timezone?: string;
  createdAt: string;
}

interface AuthContextType {
  user: UserStats | null;
  isLoading: boolean;
  login: (userData: UserStats) => void;
  logout: () => Promise<void>;
  refreshStats: () => Promise<void>;
  mutateUser: (user: Partial<UserStats> | null) => void;
  seedUser?: (userData: UserStats) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function isDeepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") {
    return false;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!isDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!isDeepEqual(objA[key], objB[key])) return false;
  }
  return true;
}

function areUserStatsEqual(previous: UserStats, next: UserStats): boolean {
  return isDeepEqual(previous, next);
}

/** A tab that returns from hiding re-reads the account's stats when its last read is older than this. */
export const STATS_REVALIDATE_AFTER_HIDDEN_MS = 20_000;

function isDocumentVisible(): boolean {
  return (
    typeof document === "undefined" ||
    (document.hidden !== true && document.visibilityState === "visible")
  );
}

// ─── Provider ────────────────────────────────────────────────

export function AuthProvider({
  children,
  initialUser,
}: {
  children: ReactNode;
  initialUser?: UserStats | null;
}) {
  const [user, setUser] = useState<UserStats | null>(() => {
    if (initialUser?.id) {
      if (getClientCacheOwner() !== initialUser.id) {
        void setClientCacheOwner(initialUser.id);
      }
      return initialUser;
    }
    if (initialUser === null) return null;
    const cached = readCachedJSON<UserStats>("/api/user/stats", { staleMs: 120_000 });
    if (cached && typeof cached.id === "number") {
      if (getClientCacheOwner() !== cached.id) {
        void setClientCacheOwner(cached.id);
      }
      return cached;
    }
    return null;
  });
  const [notesLogoutError,setNotesLogoutError] = useState(false);
  const [logoutError,setLogoutError] = useState(false);
  const [isLoading, setIsLoading] = useState(
    () =>
      initialUser === undefined &&
      !readCachedJSON<UserStats>("/api/user/stats", { staleMs: 120_000 })
  );
  const updateEpoch = useRef(0);
  const refreshSequence = useRef(0);
  const owner = useRef(user?.id ?? null);
  const needsRetry = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const inflightRefresh = useRef<{ epoch: number; sequence: number; promise: Promise<void>; again: boolean } | null>(null);
  const refreshStatsRef = useRef<() => Promise<void>>(async () => {});
  const lastReadAtRef = useRef(0);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const scheduleRetry = useCallback((attemptStartedAt = Date.now()) => {
    if (!isMountedRef.current || !needsRetry.current || !isDocumentVisible()) {
      clearRetryTimer();
      return;
    }
    clearRetryTimer();
    const delayMs = Math.max(1_000, 30_000 - (Date.now() - attemptStartedAt));
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      if (isMountedRef.current && needsRetry.current && isDocumentVisible()) {
        void refreshStatsRef.current();
      }
    }, delayMs);
  }, [clearRetryTimer]);

  const mutateUser = useCallback((newUserData: Partial<UserStats> | null) => {
    updateEpoch.current++;
    inflightRefresh.current = null;
    if (newUserData === null) {
      clearClientCache();
      clearPixelCreations();
      owner.current = null;
      void setClientCacheOwner(null);
    }
    // S3: in-memory only — no user profile is persisted to localStorage.
    setUser(previous => {
      if (newUserData === null) return null;
      if (!previous || (newUserData.id !== undefined && newUserData.id !== previous.id)) return previous;
      return { ...previous, ...newUserData };
    });
  }, []);

  const seedUser = useCallback((userData: UserStats) => {
    if (!userData || typeof userData.id !== "number") return;
    updateEpoch.current++;
    inflightRefresh.current = null;
    needsRetry.current = false;
    clearRetryTimer();
    if (owner.current !== null && owner.current !== userData.id) {
      clearClientCache();
      clearPixelCreations();
    }
    owner.current = userData.id;
    void setClientCacheOwner(userData.id);
    setUser((previous) => {
      // A copy without the Resources fields (an older cached bootstrap; the dashboard's carries no request count) never drops
      // what the full stats already said.
      const same = previous && previous.id === userData.id;
      const next = same
        ? { ...userData, resources: userData.resources ?? previous.resources, resourceRequests: userData.resourceRequests ?? previous.resourceRequests }
        : userData;
      seedClientCache("/api/user/stats", next, { url: "/api/user/stats" });
      if (previous && areUserStatsEqual(previous, next)) {
        return previous;
      }
      return next;
    });
    setIsLoading(false);
  }, [clearRetryTimer]);

  // Fetch fresh stats from the server (httpOnly cookie authenticates; no JWT
  // in JS and no Bearer headers anywhere). Single-flight per updateEpoch so
  // concurrent callers share one in-flight request.
  const refreshStats = useCallback(async (overrideEpoch?: number) => {
    const epoch = overrideEpoch ?? updateEpoch.current;
    if (inflightRefresh.current && inflightRefresh.current.epoch === epoch) {
      // A caller asking now wants the server's state as of now. The read already in flight may have been answered before
      // the change that prompted this call (a settled study session), so read once more when it finishes.
      inflightRefresh.current.again = true;
      return inflightRefresh.current.promise;
    }
    clearRetryTimer();
    const attemptStartedAt = Date.now();
    const sequence = ++refreshSequence.current;
    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(fetch, resolveApiUrl("/api/user/stats"), { credentials: "include", cache: "no-store" });
        if (res.ok) {
          const data: UserStats = await res.json();
          // An older read must not undo Apply/equip, login or logout.
          if (epoch !== updateEpoch.current || sequence !== refreshSequence.current) return;
          needsRetry.current = false;
          lastReadAtRef.current = Date.now();
          clearRetryTimer();
          if (owner.current !== null && owner.current !== data.id) { clearClientCache(); clearPixelCreations(); }
          owner.current = data.id;
          void setClientCacheOwner(data.id);
          setUser(previous => {
            if (previous && areUserStatsEqual(previous, data)) {
              return previous;
            }
            return data;
          });
        } else if (res.status === 401) {
          if (epoch !== updateEpoch.current || sequence !== refreshSequence.current) return;
          needsRetry.current = false;
          clearRetryTimer();
          updateEpoch.current++; owner.current = null;
          clearClientCache(); clearPixelCreations();
          void setClientCacheOwner(null);
          setUser(null);
        } else if (epoch === updateEpoch.current && sequence === refreshSequence.current) {
          needsRetry.current = true;
          scheduleRetry(attemptStartedAt);
        }
        // Other errors (500, network issues): don't nuke the session
      } catch (err) {
        if (epoch === updateEpoch.current && sequence === refreshSequence.current) {
          needsRetry.current = true;
          scheduleRetry(attemptStartedAt);
        }
        console.error("Failed to refresh stats:", err);
      } finally {
        if (inflightRefresh.current?.sequence === sequence) {
          inflightRefresh.current = null;
        }
      }
    })();
    const entry = { epoch, sequence, promise: undefined as unknown as Promise<void>, again: false };
    entry.promise = promise.then(() => {
      if (entry.again && isMountedRef.current && epoch === updateEpoch.current) return refreshStatsRef.current();
    });
    inflightRefresh.current = entry;
    return entry.promise;
  }, [clearRetryTimer, scheduleRetry]);

  useEffect(() => {
    refreshStatsRef.current = refreshStats;
  }, [refreshStats]);

  // On mount: validate session unless freshly seeded from bootstrap cache.
  useEffect(() => {
    let cancelled = false;
    isMountedRef.current = true;
    if (lastReadAtRef.current === 0) lastReadAtRef.current = Date.now();
    if (initialUser?.id) {
      void setClientCacheOwner(initialUser.id);
    }
    const cachedEntry = readCachedEntry<UserStats>("/api/user/stats", {
      ttlMs: 15_000,
      staleMs: 120_000,
    });
    const pathname = typeof window !== "undefined" ? window.location.pathname : "";
    const isGuestAuthRoute =
      pathname === "/login" ||
      pathname === "/register" ||
      pathname === "/forgot-password" ||
      pathname === "/reset-password";
    if (isGuestAuthRoute && !cachedEntry && !initialUser?.id) {
      queueMicrotask(() => { if (!cancelled) setIsLoading(false); });
    } else if (!cachedEntry || cachedEntry.stale) {
      void refreshStats().finally(() => { if (!cancelled) setIsLoading(false); });
    }
    const retry = () => {
      if (needsRetry.current && isDocumentVisible()) {
        void refreshStats();
      }
    };
    const visible = () => {
      if (isDocumentVisible()) {
        // Another tab or device may have settled study time while this tab was hidden; its totals are only as new as the
        // last read.
        if (!needsRetry.current && Date.now() - lastReadAtRef.current > STATS_REVALIDATE_AFTER_HIDDEN_MS) void refreshStats();
        else retry();
      } else {
        clearRetryTimer();
      }
    };
    window.addEventListener("online", retry);
    window.addEventListener("pageshow", retry);
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelled = true;
      isMountedRef.current = false;
      clearRetryTimer();
      window.removeEventListener("online", retry);
      window.removeEventListener("pageshow", retry);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refreshStats, clearRetryTimer, initialUser?.id]);

  const login = useCallback((userData: UserStats) => {
    setNotesLogoutError(false);
    setLogoutError(false);
    // A login in a previously anonymous tab can replace another tab's cookie owner.
    void import("@/lib/notes/session").then(({ invalidateNotesAccess }) => {
      invalidateNotesAccess();
    });
    needsRetry.current = false;
    clearRetryTimer();
    updateEpoch.current++;
    inflightRefresh.current = null;
    if (owner.current !== null && owner.current !== userData.id) { clearClientCache(); clearPixelCreations(); }
    owner.current = userData.id;
    void setClientCacheOwner(userData.id);
    setUser(userData);
    setIsLoading(false);
  }, [clearRetryTimer]);

  const logout = useCallback(async () => {
    setLogoutError(false);
    // Do not navigate away from unacknowledged Notes work on an explicit logout.
    // Storage failure rejects logout; the Notes consumer retains its recovery bytes.
    const { prepareNotesLogout, invalidateNotesAccess } = await import("@/lib/notes/session");
    try { await prepareNotesLogout(owner.current === null ? null : String(owner.current)); setNotesLogoutError(false); }
    catch(error) { setNotesLogoutError(true); throw error; }
    invalidateNotesAccess();
    needsRetry.current = false;
    clearRetryTimer();
    updateEpoch.current++;
    inflightRefresh.current = null;
    try {
      const response = await fetch(resolveApiUrl("/api/auth/logout"), { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error("Sign out was not confirmed.");
    } catch {
      setLogoutError(true);
      throw new Error("Sign out could not be confirmed. Reconnect and try again; Notes access is locked in this tab.");
    }
    // S3: clear cached API payloads and scratchpad drafts so the next user
    // on a shared device cannot replay this session's data.
    clearClientCache();
    clearPixelCreations();
    void setClientCacheOwner(null);
    setUser(null);
    window.location.href = "/login";
  }, [clearRetryTimer]);

  const contextValue = useMemo(
    () => ({ user, isLoading, login, logout, refreshStats, mutateUser, seedUser }),
    [user, isLoading, login, logout, refreshStats, mutateUser, seedUser]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
      {(notesLogoutError || logoutError) && user && <div role="alert" style={{ position:"fixed",bottom:"max(16px, env(safe-area-inset-bottom))",left:"50%",transform:"translateX(-50%)",zIndex:150,width:"min(92vw, 520px)",padding:"16px",borderRadius:"var(--aloft-radius-lg)",border:"1px solid var(--border-strong)",background:"var(--surface-raised)",color:"var(--text-primary)",fontSize:13,boxShadow:"0 12px 50px #0003" }}>{notesLogoutError ? "Sign out paused because Notes has unsaved changes. Keep this tab open and use Notes recovery to export or retry them." : "Sign out could not be confirmed. Reconnect and try again. Notes is locked in this tab."}<button type="button" onClick={()=>{setNotesLogoutError(false);setLogoutError(false);}} style={{ display:"block",marginTop:10,minHeight:44,color:"var(--accent-text)",background:"transparent",border:0 }}>Keep working</button></div>}
    </AuthContext.Provider>
  );
}

// ─── Hook ────────────────────────────────────────────────────

/** The signed-in user, or null outside an AuthProvider (for surfaces that also render where no provider is mounted). */
export function useOptionalUser(): UserStats | null {
  return useContext(AuthContext)?.user ?? null;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
