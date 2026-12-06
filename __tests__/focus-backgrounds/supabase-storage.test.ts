// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn((url: string, key: string, options?: unknown) => ({
    __url: url,
    __key: key,
    __options: options,
    storage: {},
  })),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: createClientMock,
}));

import {
  getStorageClient,
  setStorageClientForTesting,
  uploadBackgroundFile,
  uploadUserBackgroundFile,
} from "@/lib/supabase-storage";

describe("Supabase Storage Client Credential Resolution", () => {
  const savedEnv: Record<string, string | undefined> = {};
  const trackedKeys = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_JWT_SECRET",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    setStorageClientForTesting(null);
    for (const key of trackedKeys) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example-project.supabase.co";
  });

  afterEach(() => {
    vi.useRealTimers();
    setStorageClientForTesting(null);
    for (const key of trackedKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it("prefers SUPABASE_SECRET_KEY over legacy SUPABASE_SERVICE_ROLE_KEY and trims whitespace", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "  https://example-project.supabase.co  ";
    process.env.SUPABASE_SECRET_KEY = "  sb_secret_test_value_123  ";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "eyJ_disabled_legacy_service_role_jwt";
    process.env.SUPABASE_JWT_SECRET = "legacy-jwt-secret";

    const first = await getStorageClient();
    const second = await getStorageClient();

    expect(first).toBe(second);
    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).toHaveBeenCalledWith(
      "https://example-project.supabase.co",
      "sb_secret_test_value_123",
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    );
  });

  it("falls back to SUPABASE_SERVICE_ROLE_KEY when SUPABASE_SECRET_KEY is unset or blank", async () => {
    process.env.SUPABASE_SECRET_KEY = "   ";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "  sb_secret_rotated_in_place  ";

    await getStorageClient();

    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).toHaveBeenCalledWith(
      "https://example-project.supabase.co",
      "sb_secret_rotated_in_place",
      expect.objectContaining({
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      })
    );
  });

  it("mints a service_role HS256 JWT from SUPABASE_JWT_SECRET and refreshes it before expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
    process.env.SUPABASE_JWT_SECRET = "a-very-long-test-supabase-jwt-secret-0123456789";

    await getStorageClient();
    expect(createClientMock).toHaveBeenCalledTimes(1);
    const firstToken = createClientMock.mock.calls[0]?.[1];
    expect(typeof firstToken).toBe("string");
    expect(firstToken.split(".")).toHaveLength(3);

    // Within refresh window -> still cached
    vi.advanceTimersByTime(60 * 60 * 1000);
    await getStorageClient();
    expect(createClientMock).toHaveBeenCalledTimes(1);

    // Past 105-minute refresh threshold (before 2h expiry) -> re-minted
    vi.advanceTimersByTime(50 * 60 * 1000);
    await getStorageClient();
    expect(createClientMock).toHaveBeenCalledTimes(2);
  });

  it("throws a clear configuration error listing SUPABASE_SECRET_KEY when no credentials are set", async () => {
    await expect(getStorageClient()).rejects.toThrow(
      /SUPABASE_SECRET_KEY.*SUPABASE_SERVICE_ROLE_KEY.*SUPABASE_JWT_SECRET/
    );
  });

  it("includes actionable remediation guidance when Supabase reports disabled legacy API keys", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    setStorageClientForTesting({
      storage: {
        from: () => ({
          upload: vi.fn().mockResolvedValue({
            error: { message: "Legacy API keys are disabled" },
          }),
        }),
      },
    });

    await expect(
      uploadUserBackgroundFile(1315, Buffer.from([1, 2, 3]), "image/png")
    ).rejects.toThrow(
      /Failed to upload personal background: Legacy API keys are disabled\. Set SUPABASE_SECRET_KEY/
    );

    await expect(
      uploadBackgroundFile("anime", Buffer.from([1, 2, 3]), "image/png")
    ).rejects.toThrow(
      /Failed to upload to storage: Legacy API keys are disabled\. Set SUPABASE_SECRET_KEY/
    );

    consoleErrorSpy.mockRestore();
  });
});
