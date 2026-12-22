/** What a person can change about their avatar. Values are sRGB hex colours, so a picker can draw them as they are. */
import type { AvatarLook } from "../contracts";

export interface LookOption { value: number; label: string }

export const SKIN_TONES: readonly LookOption[] = [
  { value: 0xf3d3b8, label: "Porcelain" }, { value: 0xe6b595, label: "Peach" }, { value: 0xd29c74, label: "Honey" },
  { value: 0xb47a52, label: "Tawny" }, { value: 0x8c5a3c, label: "Umber" }, { value: 0x65412f, label: "Walnut" },
];
export const HAIR_COLOURS: readonly LookOption[] = [
  { value: 0x946240, label: "Chestnut" }, { value: 0x5e3f30, label: "Dark brown" }, { value: 0x342c30, label: "Ink" },
  { value: 0xc99a5b, label: "Wheat" }, { value: 0xa9502f, label: "Copper" }, { value: 0x8d8a8c, label: "Ash" },
  { value: 0xe3dccb, label: "Snow" }, { value: 0x74637f, label: "Dusk plum" },
];
export const HAIR_STYLES: readonly LookOption[] = [
  { value: 0, label: "Layered" }, { value: 1, label: "Cropped" }, { value: 2, label: "Long" }, { value: 3, label: "Tied up" },
];
export const TUNIC_COLOURS: readonly LookOption[] = [
  { value: 0x9bae8f, label: "Sage" }, { value: 0x6f98a0, label: "Teal" }, { value: 0x8592b4, label: "Slate blue" },
  { value: 0xab95b8, label: "Lilac" }, { value: 0xc88b8c, label: "Rose" }, { value: 0xc0694c, label: "Terracotta" },
  { value: 0xc7a15a, label: "Ochre" }, { value: 0x5f6b66, label: "Forest slate" },
];
export const TRIM_COLOURS: readonly LookOption[] = [
  { value: 0xe6dcbc, label: "Cream" }, { value: 0xf1eee4, label: "Linen" }, { value: 0xd5c4a0, label: "Oat" },
  { value: 0xcfe0d4, label: "Mint" }, { value: 0xdfcfe2, label: "Pale lilac" }, { value: 0xeccdbd, label: "Blush" },
  { value: 0xb9c6d2, label: "Mist" }, { value: 0x8b7b76, label: "Stone" },
];
export const TROUSER_COLOURS: readonly LookOption[] = [
  { value: 0x938273, label: "Grey brown" }, { value: 0x6e625c, label: "Bark" }, { value: 0x66687a, label: "Slate" },
  { value: 0xb29d7c, label: "Sand" }, { value: 0x6f7560, label: "Olive" }, { value: 0x4d464c, label: "Charcoal" },
];
export const BOOT_COLOURS: readonly LookOption[] = [
  { value: 0x8a5639, label: "Saddle brown" }, { value: 0x604232, label: "Dark leather" }, { value: 0xae7a4a, label: "Tan" },
  { value: 0x4a434a, label: "Black" }, { value: 0x8b4a40, label: "Oxblood" }, { value: 0x7d766e, label: "Stone" },
];
export const EYE_COLOURS: readonly LookOption[] = [
  { value: 0x5d8450, label: "Green" }, { value: 0x6b4630, label: "Brown" }, { value: 0x4f7598, label: "Blue" },
  { value: 0x6f7880, label: "Grey" }, { value: 0x9a7334, label: "Amber" }, { value: 0x3b3034, label: "Deep" },
];

export const DEFAULT_LOOK: Readonly<AvatarLook> = Object.freeze({
  skin: 0xe6b595, hair: 0x946240, hairStyle: 0, tunic: 0x9bae8f, trim: 0xe6dcbc, trousers: 0x938273, boots: 0x8a5639, eyes: 0x5d8450,
});

const pick = (options: readonly LookOption[], value: unknown, fallback: number): number =>
  options.some((option) => option.value === value) ? (value as number) : fallback;

/** Reads a saved or posted look. Anything missing or unknown falls back to the default, field by field. */
export function parseLook(raw: unknown): AvatarLook {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const read = (key: keyof AvatarLook, options: readonly LookOption[]): number => {
    // Own properties only, so a polluted prototype cannot choose anything.
    const value = Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
    return pick(options, value, DEFAULT_LOOK[key]);
  };
  return {
    skin: read("skin", SKIN_TONES),
    hair: read("hair", HAIR_COLOURS),
    hairStyle: read("hairStyle", HAIR_STYLES) as AvatarLook["hairStyle"],
    tunic: read("tunic", TUNIC_COLOURS),
    trim: read("trim", TRIM_COLOURS),
    trousers: read("trousers", TROUSER_COLOURS),
    boots: read("boots", BOOT_COLOURS),
    eyes: read("eyes", EYE_COLOURS),
  };
}
