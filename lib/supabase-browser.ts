// ============================================================================
// Supabase Realtime browser client (client-safe module).
// ============================================================================
// The app authenticates with its own JWT, not Supabase Auth — so this module
// minted-JWT approach is used: the server signs a Supabase-format JWT for the
// logged-in user (see /api/realtime/token), and this singleton attaches it to
// a createClient() instance so Realtime presence + postgres_changes channels
// run as `authenticated` with the user's real id.
//
// S3: the minted token is held IN MEMORY ONLY (never localStorage) and is
// requested with the httpOnly session cookie (credentials: "include").
//
// Everything degrades gracefully: if NEXT_PUBLIC_SUPABASE_URL /
// NEXT_PUBLIC_SUPABASE_ANON_KEY are not set, or the token route reports
// `enabled: false` (no SUPABASE_JWT_SECRET), every hook that uses this module
// becomes a no-op and the app falls back to its REST polling + heartbeat.
// ============================================================================
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

// In-memory minted-JWT cache (module scope). Survives client-side navigations
// but NOT page reloads — a reload simply re-mints through the cookie session.
let cachedJwt: { token: string; expiresAt: number } | null = null;
let inflightJwt: Promise<string | null> | null = null;
let sessionEpoch = 0;
const JWT_CACHE_MS = 25 * 60 * 1000; // minted tokens live 30min; refresh at 25min

export function clearRealtimeJwt(): void {
  sessionEpoch += 1;
  cachedJwt = null;
  inflightJwt = null;
  const activeClient = client;
  client = null;
  if (activeClient) {
    try {
      void activeClient.removeAllChannels();
    } catch {
      // Ignore teardown errors during logout
    }
    try {
      void activeClient.realtime.setAuth("");
    } catch {
      // Ignore teardown errors during logout
    }
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("calendar-session-ended", clearRealtimeJwt);
}

export function isRealtimeConfigured(): boolean {
  if (
    typeof window !== "undefined" &&
    (window as unknown as { __SYLF_MOCK_MODE__?: boolean }).__SYLF_MOCK_MODE__
  ) {
    return false;
  }
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/** Lazily create the browser Supabase client (auth persistence disabled — we attach our own JWT). */
export function getSupabaseBrowser(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (!isRealtimeConfigured()) return null;
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    );
  }
  return client;
}

/**
 * Obtain a Supabase-format JWT for the current user from the server.
 * Authenticates with the httpOnly session cookie; the result is cached in
 * memory only. Returns null when Realtime isn't configured or the user is
 * not authenticated.
 */
export async function getRealtimeJwt(): Promise<string | null> {
  if (typeof window === "undefined") return null;

  // 1. Reuse a still-valid in-memory token (survives client-side navigations).
  if (cachedJwt && cachedJwt.expiresAt > Date.now() && cachedJwt.token) {
    return cachedJwt.token;
  }
  if (inflightJwt) return inflightJwt;

  const requestEpoch = sessionEpoch;
  inflightJwt = (async () => {
    try {
      const res = await fetch("/api/realtime/token", {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { enabled?: boolean; token?: string };
      if (!data?.enabled || !data?.token) return null;
      if (requestEpoch !== sessionEpoch) return null;
      cachedJwt = { token: data.token, expiresAt: Date.now() + JWT_CACHE_MS };
      return data.token;
    } catch (err) {
      console.warn("[realtime] failed to fetch minted JWT — staying on polling:", err);
      return null;
    } finally {
      if (requestEpoch === sessionEpoch) {
        inflightJwt = null;
      }
    }
  })();

  return inflightJwt;
}

/** Attach the minted JWT to the client so Realtime authenticates as the user. */
export async function attachRealtimeAuth(): Promise<SupabaseClient | null> {
  const sb = getSupabaseBrowser();
  if (!sb) return null;
  const jwt = await getRealtimeJwt();
  if (!jwt) return null;
  // supabase-js asks this for a token at every heartbeat, and by default answers with the anonymous key, which puts private
  // channels out of reach within half a minute. The cache behind it also renews the 30 minute token.
  sb.realtime.accessToken = async () => (await getRealtimeJwt()) ?? sb.realtime.accessTokenValue;
  try {
    await sb.realtime.setAuth(jwt);
    return sb;
  } catch (err) {
    console.warn("[realtime] setAuth failed:", err);
    return null;
  }
}
