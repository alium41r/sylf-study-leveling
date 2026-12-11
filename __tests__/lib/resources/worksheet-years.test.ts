import { describe, expect, it } from "vitest";
import { countIn, fitYears } from "@/lib/resources/worksheets/years";

describe("worksheet year range", () => {
  it("treats a range covering every year in the bank as no range", () => {
    expect(fitYears([2018, 2025], [2018, 2025])).toBeNull();
    expect(fitYears([2010, 2030], [2018, 2025])).toBeNull();
    expect(fitYears(null, [2018, 2025])).toBeNull();
    expect(fitYears([2020, 2022], null)).toBeNull();
  });

  it("fits a kept range inside the years the bank has", () => {
    expect(fitYears([2020, 2023], [2018, 2025])).toEqual([2020, 2023]);
    expect(fitYears([2015, 2021], [2018, 2025])).toEqual([2018, 2021]);
    expect(fitYears([2027, 2029], [2018, 2025])).toEqual([2025, 2025]);
  });

  it("counts only the questions inside the range", () => {
    const chapter = { questions: 9, perYear: { 2019: 2, 2021: 3, 2024: 4 } };
    expect(countIn(chapter, null)).toBe(9);
    expect(countIn(chapter, [2020, 2024])).toBe(7);
    expect(countIn(chapter, [2022, 2023])).toBe(0);
    expect(countIn({ questions: 5 }, [2020, 2021])).toBe(5);
  });
});
