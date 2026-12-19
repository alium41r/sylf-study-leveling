import { describe, expect, it } from "vitest";
import { MAX_CALM_SESSIONS, securityRing, sheetFromKey } from "@/app/settings/account/account-model";

const unknown = { emailVerified: null, hasPassword: null, providerLinked: null, sessionCount: null };

describe("securityRing", () => {
  it("shows no score while nothing is known", () => {
    const ring = securityRing(unknown);
    expect(ring.total).toBe(0);
    expect(ring.next).toBeNull();
  });

  it("leaves unknown facts out of the denominator instead of failing them", () => {
    const ring = securityRing({ ...unknown, emailVerified: true, hasPassword: true });
    expect(ring.passed).toBe(2);
    expect(ring.total).toBe(2);
  });

  it("counts every known check and suggests verifying email first", () => {
    const ring = securityRing({ emailVerified: false, hasPassword: true, providerLinked: false, sessionCount: MAX_CALM_SESSIONS + 1 });
    expect(ring.passed).toBe(1);
    expect(ring.total).toBe(4);
    expect(ring.next).toEqual({ id: "email", sheet: "profile", label: "Verify email" });
  });

  it("falls through to devices, then linking, and ends clean when all pass", () => {
    expect(securityRing({ emailVerified: true, hasPassword: true, providerLinked: false, sessionCount: 9 }).next?.sheet).toBe("devices");
    expect(securityRing({ emailVerified: true, hasPassword: true, providerLinked: false, sessionCount: 1 }).next?.sheet).toBe("connected");
    expect(securityRing({ emailVerified: true, hasPassword: true, providerLinked: true, sessionCount: 1 }).next).toBeNull();
  });

  it("never suggests a step for a missing password (no flow exists for it)", () => {
    expect(securityRing({ ...unknown, hasPassword: false }).next).toBeNull();
  });
});

describe("sheetFromKey", () => {
  it("maps old anchors and tab values to sheets", () => {
    expect(sheetFromKey("#identity")).toBe("profile");
    expect(sheetFromKey("#security")).toBe("security");
    expect(sheetFromKey("sessions")).toBe("devices");
    expect(sheetFromKey("#connections")).toBe("connected");
    expect(sheetFromKey("#danger")).toBe("danger");
  });
  it("ignores unknown keys and hash routes", () => {
    expect(sheetFromKey("#/settings/account")).toBeNull();
    expect(sheetFromKey(null)).toBeNull();
  });
});
