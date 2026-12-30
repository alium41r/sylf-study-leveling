/** The desk companion's sprite sheet and its switch. Pure apart from the small store; nothing of the 3D engine. */
export const DESK_PET_SHEET = "/world/desk-pet/dragon.webp";
export const DESK_PET_FRAMES = "/world/desk-pet/dragon.json";
export const DESK_PET_KEY = "sylf.focus.desk-pet.v1";

export type DeskPetClip = "sleep" | "wake" | "idle" | "hop";
export interface DeskPetSheet {
  cell: number;
  columns: number;
  clips: Record<DeskPetClip, { from: number; count: number; fps: number; loop?: boolean }>;
}

export function parseDeskPetSheet(raw: unknown): DeskPetSheet | null {
  const data = raw as Partial<DeskPetSheet> | null;
  const whole = (value: unknown) => typeof value === "number" && value > 0;
  if (!data || !whole(data.cell) || !whole(data.columns)) return null;
  const clips = (["sleep", "wake", "idle", "hop"] as const).map((name) => data.clips?.[name]);
  return clips.every((clip) => clip && clip.from >= 0 && whole(clip.count) && whole(clip.fps)) ? (data as DeskPetSheet) : null;
}

/** Where a frame sits, as CSS background offsets for a box `size` wide. */
export function framePosition(sheet: DeskPetSheet, frame: number, size: number) {
  return `${-(frame % sheet.columns) * size}px ${-Math.floor(frame / sheet.columns) * size}px`;
}
