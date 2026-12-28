/** @vitest-environment node */
import { describe, it, expect } from "vitest";
import { getPasswordStrength } from "@/app/components/PasswordStrengthMeter";

describe("Phase 2: Password Strength Logic", () => {
  it("returns score 0 for empty password", () => {
    const result = getPasswordStrength("");
    expect(result.score).toBe(0);
    expect(result.label).toBe("");
  });

  it("classifies short, simple passwords as Weak", () => {
    const result = getPasswordStrength("12345");
    expect(result.score).toBe(1);
    expect(result.label).toBe("Weak");
  });

  it("classifies passwords with mixed criteria as Fair or Good", () => {
    const fair = getPasswordStrength("hunter123");
    expect(fair.score).toBeGreaterThanOrEqual(2);

    const good = getPasswordStrength("Hunter1234");
    expect(good.score).toBeGreaterThanOrEqual(3);
  });

  it("classifies complex passwords as Strong", () => {
    const strong = getPasswordStrength("ShadowMonarch!99#");
    expect(strong.score).toBe(4);
    expect(strong.label).toBe("Strong");
  });

  it("classifies long diverse random character strings as Strong", () => {
    const longPass = getPasswordStrength("k9!mX7#qL2$wP5@vB8");
    expect(longPass.score).toBe(4);
    expect(longPass.label).toBe("Strong");
  });
});
