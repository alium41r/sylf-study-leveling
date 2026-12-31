import { describe, it, expect } from "vitest";
import {
  isRankSufficient,
  calculateSetBundlePrice,
} from "@/lib/shop-items";
import { CATALOG_ITEMS as ARCHIVED_CATALOG_ITEMS } from "@/archive/legacy_catalog/shop-items.legacy";

describe("The old shop catalogue, kept for items people already own", () => {
  describe("Rank Gating & Weight Calculations", () => {
    it("evaluates rank sufficiency accurately across all 8 tiers", () => {
      expect(isRankSufficient("RANK E", "RANK E")).toBe(true);
      expect(isRankSufficient("RANK E", "RANK D")).toBe(false);
      expect(isRankSufficient("RANK D", "RANK E")).toBe(true);
      expect(isRankSufficient("RANK S", "RANK A")).toBe(true);
      expect(isRankSufficient("RANK S", "MONARCH")).toBe(false);
      expect(isRankSufficient("MONARCH", "MONARCH")).toBe(true);
      expect(isRankSufficient("MONARCH", "RANK E")).toBe(true);
    });

    it("handles shorthand rank notations gracefully", () => {
      expect(isRankSufficient("S", "RANK A")).toBe(true);
      expect(isRankSufficient("E", "RANK D")).toBe(false);
      expect(isRankSufficient("A", "RANK A")).toBe(true);
    });
  });

  describe("Set Bundle 15% Discount Engine", () => {
    it("calculates 15% discount price with floor rounding", () => {
      // Rookie Explorer pieces: 100 + 150 + 120 + 100 = 470. 15% discount -> 470 * 0.85 = 399.5 -> 399
      const rookiePrices = [100, 150, 120, 100];
      expect(calculateSetBundlePrice(rookiePrices, 15)).toBe(399);

      // Vanguard Plate pieces: 250 + 350 + 280 + 250 = 1130. 15% discount -> 1130 * 0.85 = 960.5 -> 960
      const vanguardPrices = [250, 350, 280, 250];
      expect(calculateSetBundlePrice(vanguardPrices, 15)).toBe(960);
    });
  });

  describe("Catalog Integrity & Set Bundle Decomposition", () => {
    it("ensures every set bundle has 4 corresponding individual equipment pieces in catalog", () => {
      const bundles = ARCHIVED_CATALOG_ITEMS.filter((i) => i.category === "SET_BUNDLE");
      expect(bundles.length).toBeGreaterThanOrEqual(10);

      bundles.forEach((bundle) => {
        expect(bundle.setKey).toBeDefined();
        const pieces = ARCHIVED_CATALOG_ITEMS.filter(
          (i) => i.setKey === bundle.setKey && i.category === "EQUIPMENT"
        );
        expect(pieces.length).toBe(4);

        const slots = pieces.map((p) => p.slot).sort();
        expect(slots).toEqual(["BOOTS", "CHESTPLATE", "HELMET", "PANTS"]);
      });
    });
  });
});
