/**
 * ============================================================================
 * Account Actions Capability Boundary (Phase 1D-G)
 * ============================================================================
 * Web-facing facade over `@/lib/account-capability` preserving typed `UserStats`
 * results without statically importing `@/mobile/...`.
 * ============================================================================
 */

import type { UserStats } from "@/app/components/AuthProvider";
import {
  getAccountCapability as getBaseAccountCapability,
  setAccountCapability as setBaseAccountCapability,
  registerMobileAccountCapabilities,
  WebProductionAccountCapability,
  type AccountActionResult as BaseAccountActionResult,
  type AccountCapability as BaseAccountCapability,
  type MobileAccountCapabilityFactories,
} from "@/lib/account-capability";

export type AccountActionResult = BaseAccountActionResult<UserStats>;
export type AccountCapability = BaseAccountCapability<UserStats>;
export type { MobileAccountCapabilityFactories };
export { registerMobileAccountCapabilities, WebProductionAccountCapability };

export function getAccountCapability(): AccountCapability {
  return getBaseAccountCapability() as AccountCapability;
}

export function setAccountCapability(capability: BaseAccountCapability<unknown> | null): void {
  setBaseAccountCapability(capability);
}
