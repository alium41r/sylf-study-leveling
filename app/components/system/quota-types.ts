export interface QuotaInfo {
  used: number;
  /** `null` when the account holds the unlimited entitlement (no finite cap). */
  limit: number | null;
  /** `null` when the account holds the unlimited entitlement. */
  remaining: number | null;
  resetsAt: string;
  allowed?: boolean;
  /**
   * Explicit unlimited state for a configured owner account. Server-derived
   * from the authenticated session only — the client can neither set nor
   * request it.
   */
  unlimited?: boolean;
}
