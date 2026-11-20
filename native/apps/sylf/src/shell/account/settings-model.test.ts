import { describe, expect, it } from "vitest";
import {
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
  countSocialLinks,
  modeLabel,
  nextSettingsRailIndex,
  summarizeCosmetics,
  summarizeSocialLinks,
  timezoneDiffers,
  validateEmailChange,
  validatePasswordChange,
  validatePasswordFields,
  verificationMethod,
} from "./settings-model";

describe("settings-model", () => {
  it("covers every settings group cleanly without duplicate section ids", () => {
    const ids = SETTINGS_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const group of SETTINGS_GROUPS) {
      expect(SETTINGS_SECTIONS.some((s) => s.group === group.id)).toBe(true);
    }
  });

  it("navigates rail indices with wrap-around and boundaries", () => {
    expect(nextSettingsRailIndex("ArrowDown", 0, 7)).toBe(1);
    expect(nextSettingsRailIndex("ArrowDown", 6, 7)).toBe(0);
    expect(nextSettingsRailIndex("ArrowDown", -1, 7)).toBe(0);
    expect(nextSettingsRailIndex("ArrowUp", 0, 7)).toBe(6);
    expect(nextSettingsRailIndex("ArrowUp", -1, 7)).toBe(6);
    expect(nextSettingsRailIndex("Home", 4, 7)).toBe(0);
    expect(nextSettingsRailIndex("End", 2, 7)).toBe(6);
    expect(nextSettingsRailIndex("ArrowLeft", 2, 7)).toBeNull();
    expect(nextSettingsRailIndex("ArrowDown", 0, 0)).toBeNull();
  });

  it("summarizes equipped cosmetics and social links concisely", () => {
    expect(summarizeCosmetics({ activeTitle: "Novice", activeFrame: "none", activeNameColor: "default" })).toBe("Default");
    expect(summarizeCosmetics({ activeTitle: "title_scholar", activeFrame: "frame_gold", activeNameColor: "color_cyan" })).toBe("Scholar · Framed · Tinted");
    expect(countSocialLinks({ github: "octo", twitter: "  ", website: "https://sylf.app" })).toBe(2);
    expect(summarizeSocialLinks(undefined)).toBe("None added");
    expect(summarizeSocialLinks({ github: "octo" })).toBe("1 link");
    expect(summarizeSocialLinks({ github: "octo", discord: "octo#1" })).toBe("2 links");
  });

  it("detects device timezone mismatch and formats modes", () => {
    expect(timezoneDiffers("America/New_York", "Europe/London")).toBe(true);
    expect(timezoneDiffers("Europe/London", "Europe/London")).toBe(false);
    expect(timezoneDiffers(null, "Europe/London")).toBe(false);
    expect(timezoneDiffers("Europe/London", null)).toBe(false);
    expect(modeLabel("system")).toBe("Auto");
    expect(modeLabel("light")).toBe("Day");
    expect(modeLabel("dark")).toBe("Night");
  });

  it("validates password updates against length, mismatch, and reuse", () => {
    expect(validatePasswordChange({ current: "oldpass", next: "123", confirm: "" })).toBe("Use at least 6 characters.");
    expect(validatePasswordChange({ current: "oldpass", next: "newpass1", confirm: "newpass2" })).toBe("Passwords do not match.");
    expect(validatePasswordChange({ current: "samepass", next: "samepass", confirm: "samepass" })).toBe("Choose a different password.");
    expect(validatePasswordChange({ current: "oldpass", next: "newpass1", confirm: "newpass1" })).toBeNull();
    expect(validatePasswordFields({ current: "oldpass", next: "123", confirm: "456" })).toEqual({
      next: "Use at least 6 characters.",
      confirm: "Passwords do not match.",
    });
  });

  it("validates email drafts and picks verification method by password availability", () => {
    expect(validateEmailChange("", "a@b.com")).toBe("Enter an email address.");
    expect(validateEmailChange("not-an-email", "a@b.com")).toBe("Enter a valid email address.");
    expect(validateEmailChange("A@B.com", "a@b.com")).toBe("Enter a different email address.");
    expect(validateEmailChange("next@sylf.app", "a@b.com")).toBeNull();
    expect(verificationMethod({ verificationStatus: "UNVERIFIED", hasPassword: true })).toBe("password");
    expect(verificationMethod({ verificationStatus: "UNVERIFIED", hasPassword: false })).toBe("code");
    expect(verificationMethod({ verificationStatus: "VERIFIED", hasPassword: true })).toBe("code");
  });
});
