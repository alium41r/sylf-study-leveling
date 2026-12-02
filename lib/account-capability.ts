/**
 * ============================================================================
 * Shared Account Actions Capability Contract & Registry
 * ============================================================================
 * Mediates security-sensitive and destructive account operations without
 * creating an `app/ -> mobile/` import cycle.
 *
 * - Web: executes standard fetch calls against Next.js Route Handlers.
 * - Mobile Mock: registered at mobile boot via `registerMobileAccountCapabilities`.
 * - Mobile Normal (Pre-Auth): fails closed with an explicit descriptive error,
 *   even if invoked before mobile adapters register.
 * ============================================================================
 */

export interface AccountActionResult<TUser = unknown> {
  ok: boolean;
  message?: string;
  error?: string;
  data?: {
    user?: TUser;
    isCurrent?: boolean;
    [key: string]: unknown;
  };
}

export interface AccountCapability<TUser = unknown> {
  updateAccount: (payload: {
    username?: string;
    name?: string;
    email?: string;
    timezone?: string;
    currentPassword?: string;
    code?: string;
  }) => Promise<AccountActionResult<TUser>>;

  sendEmailVerification: () => Promise<AccountActionResult<TUser>>;

  changePassword: (payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<AccountActionResult<TUser>>;

  sendSecurityCode: (
    action: "RESET_PROGRESS" | "DELETE_ACCOUNT" | "CHANGE_EMAIL"
  ) => Promise<AccountActionResult<TUser>>;

  resetProgress: (payload: { code?: string; password?: string }) => Promise<AccountActionResult<TUser>>;

  deleteAccount: (payload: { code?: string; password?: string }) => Promise<AccountActionResult<TUser>>;

  revokeSession: (sessionId: string) => Promise<AccountActionResult<TUser>>;

  disconnectProvider: (providerId: string) => Promise<AccountActionResult<TUser>>;

  logoutThisDevice: () => Promise<AccountActionResult<TUser>>;

  logoutAllDevices: (password: string) => Promise<AccountActionResult<TUser>>;
}

export interface MobileAccountCapabilityFactories {
  createMock: () => AccountCapability;
  createPreAuth: () => AccountCapability;
}

/**
 * Default production Web capability — executes standard fetch calls to Route Handlers.
 */
export class WebProductionAccountCapability implements AccountCapability {
  async updateAccount(payload: {
    username?: string;
    name?: string;
    email?: string;
    timezone?: string;
    currentPassword?: string;
    code?: string;
  }): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/user/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error, data };
    } catch {
      return { ok: false, error: "Network error. Failed to update account." };
    }
  }

  async sendEmailVerification(): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/auth/verify-email/send", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error };
    } catch {
      return { ok: false, error: "Network error. Failed to send verification email." };
    }
  }

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/user/security", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "password", ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error };
    } catch {
      return { ok: false, error: "Network error. Failed to update password." };
    }
  }

  async sendSecurityCode(
    action: "RESET_PROGRESS" | "DELETE_ACCOUNT" | "CHANGE_EMAIL"
  ): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/user/security/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error };
    } catch {
      return { ok: false, error: "Network error. Failed to send verification code." };
    }
  }

  async resetProgress(payload: { code?: string; password?: string }): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/user/reset-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error };
    } catch {
      return { ok: false, error: "Network error. Failed to reset progression." };
    }
  }

  async deleteAccount(payload: { code?: string; password?: string }): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/user/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error };
    } catch {
      return { ok: false, error: "Network error. Could not delete account." };
    }
  }

  async revokeSession(sessionId: string): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/user/sessions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error, data };
    } catch {
      return { ok: false, error: "Network error. Failed to revoke session." };
    }
  }

  async disconnectProvider(providerId: string): Promise<AccountActionResult> {
    try {
      const res = await fetch(`/api/user/connections/${encodeURIComponent(providerId)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error };
    } catch {
      return { ok: false, error: "Network error. Failed to disconnect account." };
    }
  }

  async logoutThisDevice(): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      return { ok: res.ok };
    } catch {
      return { ok: true }; // Proceed locally on network failure
    }
  }

  async logoutAllDevices(password: string): Promise<AccountActionResult> {
    try {
      const res = await fetch("/api/auth/logout-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, message: data.message, error: data.error };
    } catch {
      return { ok: false, error: "Network error. Could not revoke all sessions." };
    }
  }
}

/**
 * Safety-net fail-closed capability used if a mobile runtime invokes account
 * actions before mobile adapters register their factories.
 */
class FailClosedMobileAccountCapability implements AccountCapability {
  private static readonly DEFERRED_ERROR =
    "This operation is unavailable: Mobile authentication and account management are deferred to Phase 2.";

  private fail(): Promise<AccountActionResult> {
    return Promise.resolve({ ok: false, error: FailClosedMobileAccountCapability.DEFERRED_ERROR });
  }

  updateAccount(): Promise<AccountActionResult> {
    return this.fail();
  }
  sendEmailVerification(): Promise<AccountActionResult> {
    return this.fail();
  }
  changePassword(): Promise<AccountActionResult> {
    return this.fail();
  }
  sendSecurityCode(): Promise<AccountActionResult> {
    return this.fail();
  }
  resetProgress(): Promise<AccountActionResult> {
    return this.fail();
  }
  deleteAccount(): Promise<AccountActionResult> {
    return this.fail();
  }
  revokeSession(): Promise<AccountActionResult> {
    return this.fail();
  }
  disconnectProvider(): Promise<AccountActionResult> {
    return this.fail();
  }
  logoutThisDevice(): Promise<AccountActionResult> {
    return this.fail();
  }
  logoutAllDevices(): Promise<AccountActionResult> {
    return this.fail();
  }
}

let mobileFactories: MobileAccountCapabilityFactories | null = null;
let activeAccountCapability: AccountCapability | null = null;

/**
 * Registers mobile-specific capability factories at mobile runtime boot.
 */
export function registerMobileAccountCapabilities(
  factories: MobileAccountCapabilityFactories | null
): void {
  mobileFactories = factories;
}

function resolveDefaultCapability(): AccountCapability {
  const isMobile =
    typeof window !== "undefined" &&
    Boolean((window as unknown as { __SYLF_MOBILE_PLATFORM__?: boolean }).__SYLF_MOBILE_PLATFORM__);

  if (isMobile) {
    const isMock =
      (typeof window !== "undefined" &&
        Boolean((window as unknown as { __SYLF_MOCK_MODE__?: boolean }).__SYLF_MOCK_MODE__)) ||
      (typeof process !== "undefined" && process.env?.VITE_ENABLE_MOCK_API === "true");

    if (isMock && mobileFactories) {
      return mobileFactories.createMock();
    }
    if (mobileFactories) {
      return mobileFactories.createPreAuth();
    }
    return new FailClosedMobileAccountCapability();
  }

  return new WebProductionAccountCapability();
}

/**
 * Returns the current active account capability handler.
 * Automatically resolves environment-specific capability if not explicitly overridden:
 * - Mobile Platform (Mock Enabled) -> registered MockAccountCapability
 * - Mobile Platform (Normal Pre-Auth) -> registered PreAuthMobileAccountCapability (or fail-closed fallback)
 * - Web Environment -> WebProductionAccountCapability
 */
export function getAccountCapability(): AccountCapability {
  if (!activeAccountCapability) {
    activeAccountCapability = resolveDefaultCapability();
  }
  return activeAccountCapability;
}

/**
 * Overrides the active capability handler (used by test harnesses or mock initializers).
 */
export function setAccountCapability(capability: AccountCapability | null): void {
  activeAccountCapability = capability;
}
