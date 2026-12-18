import { beforeEach, describe, expect, it } from "vitest";
import { CONSENT_KEY, consentKey, setConsentOwner, sylvieConsent } from "@/app/canvas/components/sylvie/consent";
import { clearClientCache } from "@/lib/client-data-cache";
import { workspaceStorageKey } from "@/lib/workspace/store";

describe("canvas persistence is per user", () => {
  beforeEach(() => { localStorage.clear(); setConsentOwner(null); sylvieConsent.reload(); });

  it("does not hand one user's consent to another", () => {
    setConsentOwner(1);
    sylvieConsent.set("yes");
    expect(localStorage.getItem(`${CONSENT_KEY}:1`)).toBe("yes");
    setConsentOwner(2);
    expect(consentKey()).toBe(`${CONSENT_KEY}:2`);
    expect(sylvieConsent.get()).toBeNull();
    setConsentOwner(1);
    expect(sylvieConsent.get()).toBe("yes");
  });

  it("logout removes layout and consent keys and resets the in-memory answer", () => {
    setConsentOwner(1);
    sylvieConsent.set("yes");
    localStorage.setItem(workspaceStorageKey(1), "{}");
    localStorage.setItem("unrelated", "keep");
    clearClientCache();
    expect(localStorage.getItem(workspaceStorageKey(1))).toBeNull();
    expect(localStorage.getItem(`${CONSENT_KEY}:1`)).toBeNull();
    expect(localStorage.getItem("unrelated")).toBe("keep");
    expect(sylvieConsent.get()).toBeNull();
  });
});
