import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import { pdfPageMaps } from "@/lib/notes/pdf";
import { InkScene, brushFor } from "@/lib/notes/reader";
import { annotationPageSeed, decodeUpdate, encodeUpdate, isAnnotationKey, pdfAnnotationKey, seededPageDoc } from "@/lib/resources/annotation-keys";

const HASH = "a".repeat(64);
const write = (doc: Y.Doc, x: number) => {
  const scene = new InkScene(doc, { records: pdfPageMaps(doc).ink });
  scene.begin(brushFor("pen", { color: "#1f2a44", width: 2, input: "mouse" }));
  scene.append([[x, 10, 0.5, 0, 0, 0, 0, 0], [x + 20, 30, 0.5, 16, 0, 0, 0, 0]]);
  scene.end();
  return scene;
};

describe("Resources annotation keys", () => {
  it("accepts only the two document shapes", () => {
    expect(isAnnotationKey(pdfAnnotationKey(HASH.toUpperCase()))).toBe(true);
    expect(isAnnotationKey("worksheet:abc-123")).toBe(true);
    for (const bad of ["pdf:abc", `pdf:${HASH}x`, "note:1", "worksheet:", "worksheet:ABC", 7, null]) expect(isAnnotationKey(bad)).toBe(false);
  });

  it("seeds every page with the same bytes", () => {
    expect([...annotationPageSeed()]).toEqual([...annotationPageSeed()]);
    const doc = seededPageDoc();
    expect(() => pdfPageMaps(doc)).not.toThrow();
    expect(new InkScene(doc, { records: pdfPageMaps(doc).ink }).paper().template).toBe("blank");
  });

  // The bug a random seed would cause: two devices each start the page, write, and meet; one device's strokes vanish.
  it("keeps the strokes of two devices that each started the page", () => {
    const a = seededPageDoc(), b = seededPageDoc();
    write(a, 10);
    write(b, 200);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const strokes = (doc: Y.Doc) => new InkScene(doc, { records: pdfPageMaps(doc).ink }).strokes().length;
    expect(strokes(a)).toBe(2);
    expect(strokes(b)).toBe(2);
  });

  it("round-trips updates through base64 and refuses what is not base64", () => {
    const bytes = new Uint8Array(70_000).map((_, i) => i % 251);
    expect([...decodeUpdate(encodeUpdate(bytes))!]).toEqual([...bytes]);
    for (const bad of ["", "abc", "@@@@", 12, null]) expect(decodeUpdate(bad)).toBeNull();
  });
});
