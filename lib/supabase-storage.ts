// ============================================================================
// Supabase Storage Service (Server-Only)
// ============================================================================
// Manages the 'focus-backgrounds' official bucket.
// Object path structure within bucket: <category-slug>/<safe-name>.<ext>
// (never duplicates the bucket name in the object path).
// ============================================================================
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SignJWT } from "jose";
import crypto from "crypto";
import fs from "fs";
import path from "path";

export const FOCUS_BACKGROUNDS_BUCKET = "focus-backgrounds";

function isLoopbackDatabaseUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  } catch {
    return false;
  }
}

function usesLocalDevStorage(): boolean {
  if (cachedClient) return false;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) return false;
  return process.env.NODE_ENV !== "production" || isLoopbackDatabaseUrl(process.env.DATABASE_URL);
}

function localStorageRoot(): string {
  return path.resolve(process.cwd(), ".local-storage");
}

function normalizeScopedObjectPath(
  bucket: string,
  storagePath: string,
  requiredPrefix?: string
): string | null {
  let cleanPath = storagePath.replace(/^\/+/, "");
  if (cleanPath.startsWith(`${bucket}/`)) {
    cleanPath = cleanPath.substring(`${bucket}/`.length);
  }
  if (!cleanPath || cleanPath.includes("..") || cleanPath.includes("\\") || cleanPath.includes("\0")) {
    return null;
  }
  if (requiredPrefix && !cleanPath.startsWith(requiredPrefix)) {
    return null;
  }
  return cleanPath;
}

function resolveSafeLocalFile(bucket: string, cleanPath: string): string {
  if (!cleanPath || cleanPath.includes("..") || cleanPath.includes("\\") || cleanPath.includes("\0")) {
    throw new Error("Invalid storage path");
  }
  const root = path.resolve(localStorageRoot(), bucket);
  const target = path.resolve(root, cleanPath);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new Error("Invalid storage path");
  }
  return target;
}

const MIME_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

let cachedClient: SupabaseClient | null = null;

/** For unit testing: inject a mock client or reset to null */
export function setStorageClientForTesting(client: { storage: unknown } | SupabaseClient | null) {
  cachedClient = client as SupabaseClient | null;
}

/**
 * Creates an authorized server-side Supabase client.
 * Strictly server-only: never exposes service-role keys to browser.
 */
export async function getStorageClient(): Promise<SupabaseClient> {
  if (cachedClient) return cachedClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is not configured.");
  }

  // Check if explicit service role key is provided in environment
  let token = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // Fallback: mint a service_role JWT using the Supabase JWT secret
  if (!token) {
    const jwtSecret = process.env.SUPABASE_JWT_SECRET;
    if (!jwtSecret) {
      throw new Error(
        "Neither SUPABASE_SERVICE_ROLE_KEY nor SUPABASE_JWT_SECRET is configured. Storage management is unavailable."
      );
    }
    const secret = new TextEncoder().encode(jwtSecret);
    token = await new SignJWT({
      role: "service_role",
      iss: "supabase",
      sub: "service_role",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("2h")
      .sign(secret);
  }

  cachedClient = createClient(url, token, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedClient;
}

/**
 * Returns the public CDN URL for a given background storage path.
 * Format: https://<project>.supabase.co/storage/v1/object/public/focus-backgrounds/<category-slug>/<filename>
 */
export function getBackgroundPublicUrl(storagePath: string): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return "";
  // Strip any leading slashes or accidental bucket prefixes
  let cleanPath = storagePath.replace(/^\/+/, "");
  if (cleanPath.startsWith(`${FOCUS_BACKGROUNDS_BUCKET}/`)) {
    cleanPath = cleanPath.substring(`${FOCUS_BACKGROUNDS_BUCKET}/`.length);
  }
  return `${url}/storage/v1/object/public/${FOCUS_BACKGROUNDS_BUCKET}/${cleanPath}`;
}

/**
 * Uploads an image buffer to the 'focus-backgrounds' bucket.
 * Target path: <categorySlug>/<safe-name>.<ext>
 */
export async function uploadBackgroundFile(
  categorySlug: string,
  buffer: Buffer,
  mimeType: string
): Promise<{ storagePath: string; publicUrl: string }> {
  const client = await getStorageClient();
  const ext = MIME_EXTENSION[mimeType] ?? "jpg";
  const cleanCategory = categorySlug.toLowerCase().replace(/[^a-z0-9-_]/g, "");
  const randomSuffix = crypto.randomBytes(8).toString("hex");
  const filename = `bg_${Date.now()}_${randomSuffix}.${ext}`;

  // Preferred path: <category-slug>/<filename>
  const storagePath = `${cleanCategory}/${filename}`;

  const { error } = await client.storage
    .from(FOCUS_BACKGROUNDS_BUCKET)
    .upload(storagePath, buffer, {
      contentType: mimeType,
      cacheControl: "31536000, immutable", // 1 year cache
      upsert: false,
    });

  if (error) {
    console.error("[supabase-storage] Upload failed:", error);
    throw new Error(`Failed to upload to storage: ${error.message}`);
  }

  const publicUrl = getBackgroundPublicUrl(storagePath);
  return { storagePath, publicUrl };
}

/**
 * Removes an object from the 'focus-backgrounds' bucket.
 */
export async function deleteBackgroundFile(
  storagePath: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const client = await getStorageClient();
    let cleanPath = storagePath.replace(/^\/+/, "");
    if (cleanPath.startsWith(`${FOCUS_BACKGROUNDS_BUCKET}/`)) {
      cleanPath = cleanPath.substring(`${FOCUS_BACKGROUNDS_BUCKET}/`.length);
    }

    const { error } = await client.storage
      .from(FOCUS_BACKGROUNDS_BUCKET)
      .remove([cleanPath]);

    if (error) {
      console.warn(`[supabase-storage] Delete warning for "${cleanPath}":`, error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err: unknown) {
    console.error("[supabase-storage] Delete error:", err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Deletes multiple background files from the storage bucket.
 * Useful when cascading a category deletion.
 */
export async function deleteMultipleBackgroundFiles(
  storagePaths: string[]
): Promise<{ ok: boolean; deletedCount: number; errors: string[] }> {
  if (!storagePaths.length) return { ok: true, deletedCount: 0, errors: [] };

  const client = await getStorageClient();
  const cleanPaths = storagePaths.map((p) => {
    let clean = p.replace(/^\/+/, "");
    if (clean.startsWith(`${FOCUS_BACKGROUNDS_BUCKET}/`)) {
      clean = clean.substring(`${FOCUS_BACKGROUNDS_BUCKET}/`.length);
    }
    return clean;
  });

  const { error } = await client.storage
    .from(FOCUS_BACKGROUNDS_BUCKET)
    .remove(cleanPaths);

  if (error) {
    console.warn("[supabase-storage] Batch delete warning:", error.message);
    return { ok: false, deletedCount: 0, errors: [error.message] };
  }

  return { ok: true, deletedCount: cleanPaths.length, errors: [] };
}

// ─── User Personal Focus Backgrounds (Phase 5A) ───────────────────────────────

export const USER_FOCUS_BACKGROUNDS_BUCKET = "focus-backgrounds-user";

/**
 * Uploads a validated user personal background to the private storage bucket.
 * Target path structure: <userId>/usr_<timestamp>_<random>.<ext>
 * Never trusts or incorporates client-provided filenames.
 */
export async function uploadUserBackgroundFile(
  userId: number,
  buffer: Buffer,
  mimeType: string
): Promise<{ storagePath: string }> {
  if (!userId || userId <= 0) {
    throw new Error("Invalid userId for user background upload");
  }

  const ext = MIME_EXTENSION[mimeType] ?? "jpg";
  const randomSuffix = crypto.randomBytes(8).toString("hex");
  const filename = `usr_${Date.now()}_${randomSuffix}.${ext}`;

  // Enforce server-constructed path: <userId>/<safe-filename>
  const storagePath = `${userId}/${filename}`;

  if (usesLocalDevStorage()) {
    const file = resolveSafeLocalFile(USER_FOCUS_BACKGROUNDS_BUCKET, storagePath);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buffer);
    return { storagePath };
  }

  const client = await getStorageClient();
  const { error } = await client.storage
    .from(USER_FOCUS_BACKGROUNDS_BUCKET)
    .upload(storagePath, buffer, {
      contentType: mimeType,
      cacheControl: "3600", // private short-term browser cache
      upsert: false,
    });

  if (error) {
    console.error("[supabase-storage] User background upload failed:", error);
    throw new Error(`Failed to upload personal background: ${error.message}`);
  }

  return { storagePath };
}

/**
 * Generates an ephemeral signed delivery URL for a personal background.
 * Defense in depth: Validates that the storagePath begins with `<userId>/`.
 * Never accepts arbitrary paths from client without ownership binding.
 */
export async function getUserBackgroundSignedUrl(
  userId: number,
  storagePath: string,
  expiresInSeconds: number = 3600
): Promise<{ signedUrl: string | null; error?: string }> {
  try {
    const expectedPrefix = `${userId}/`;
    const cleanPath = normalizeScopedObjectPath(USER_FOCUS_BACKGROUNDS_BUCKET, storagePath, expectedPrefix);
    if (!cleanPath) {
      console.error(
        `[supabase-storage] Security: Path traversal or cross-user access rejected for user '${userId}'`
      );
      return { signedUrl: null, error: "Access denied: invalid storage path ownership" };
    }

    if (usesLocalDevStorage()) {
      return { signedUrl: null };
    }

    const client = await getStorageClient();
    const { data, error } = await client.storage
      .from(USER_FOCUS_BACKGROUNDS_BUCKET)
      .createSignedUrl(cleanPath, expiresInSeconds);

    if (error || !data?.signedUrl) {
      console.warn(`[supabase-storage] Signed URL generation failed for '${cleanPath}':`, error?.message);
      return { signedUrl: null, error: error?.message || "Failed to generate signed URL" };
    }

    return { signedUrl: data.signedUrl };
  } catch (err: unknown) {
    console.error("[supabase-storage] Signed URL error:", err);
    return { signedUrl: null, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Deletes an object from the private 'focus-backgrounds-user' bucket.
 * Defense in depth: Validates that the storagePath strictly starts with `<userId>/`.
 */
export async function deleteUserBackgroundFile(
  userId: number,
  storagePath: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const expectedPrefix = `${userId}/`;
    const cleanPath = normalizeScopedObjectPath(USER_FOCUS_BACKGROUNDS_BUCKET, storagePath, expectedPrefix);
    if (!cleanPath) {
      console.error(
        `[supabase-storage] Security: Cross-user or invalid delete rejected for user '${userId}'`
      );
      return { ok: false, error: "Access denied: invalid storage path ownership" };
    }

    if (usesLocalDevStorage()) {
      const userRoot = resolveSafeLocalFile(USER_FOCUS_BACKGROUNDS_BUCKET, String(userId));
      const file = resolveSafeLocalFile(USER_FOCUS_BACKGROUNDS_BUCKET, cleanPath);
      if (!file.startsWith(`${userRoot}${path.sep}`)) {
        return { ok: false, error: "Access denied: invalid storage path ownership" };
      }
      if (fs.existsSync(file) && fs.statSync(file).isFile()) fs.unlinkSync(file);
      return { ok: true };
    }

    const client = await getStorageClient();
    const { error } = await client.storage
      .from(USER_FOCUS_BACKGROUNDS_BUCKET)
      .remove([cleanPath]);

    if (error) {
      console.warn(`[supabase-storage] User file delete warning for "${cleanPath}":`, error.message);
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err: unknown) {
    console.error("[supabase-storage] User file delete error:", err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Reads an authenticated user's personal focus background bytes for CSP-safe same-origin proxying.
 * Enforces strict `<userId>/` ownership prefix and path traversal defense.
 */
export async function readUserBackgroundFile(
  userId: number,
  storagePath: string
): Promise<Buffer | null> {
  const expectedPrefix = `${userId}/`;
  const cleanPath = normalizeScopedObjectPath(USER_FOCUS_BACKGROUNDS_BUCKET, storagePath, expectedPrefix);
  if (!cleanPath) {
    return null;
  }

  if (usesLocalDevStorage()) {
    const userRoot = resolveSafeLocalFile(USER_FOCUS_BACKGROUNDS_BUCKET, String(userId));
    const file = resolveSafeLocalFile(USER_FOCUS_BACKGROUNDS_BUCKET, cleanPath);
    if (!file.startsWith(`${userRoot}${path.sep}`)) return null;
    return fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file) : null;
  }

  const client = await getStorageClient();
  const { data, error } = await client.storage.from(USER_FOCUS_BACKGROUNDS_BUCKET).download(cleanPath);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

/**
 * Reads an official focus background bytes for CSP-safe same-origin proxying.
 */
export async function readOfficialBackgroundFile(storagePath: string): Promise<Buffer | null> {
  const cleanPath = normalizeScopedObjectPath(FOCUS_BACKGROUNDS_BUCKET, storagePath);
  if (!cleanPath) return null;

  const publicRoot = path.resolve(process.cwd(), "public", "focus-backgrounds");
  const publicCandidate = path.resolve(publicRoot, cleanPath);
  if (
    publicCandidate.startsWith(`${publicRoot}${path.sep}`) &&
    fs.existsSync(publicCandidate) &&
    fs.statSync(publicCandidate).isFile()
  ) {
    return fs.readFileSync(publicCandidate);
  }

  if (usesLocalDevStorage()) {
    const localCandidate = resolveSafeLocalFile(FOCUS_BACKGROUNDS_BUCKET, cleanPath);
    return fs.existsSync(localCandidate) && fs.statSync(localCandidate).isFile() ? fs.readFileSync(localCandidate) : null;
  }

  const client = await getStorageClient();
  const { data, error } = await client.storage.from(FOCUS_BACKGROUNDS_BUCKET).download(cleanPath);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

