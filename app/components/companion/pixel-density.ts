/**
 * Pixel density presets.
 *
 * A small, bounded, **validated** set rather than a slider: 32/40/48/64 are the
 * resolutions the engine has been measured and tested at since Phase 0, and an
 * arbitrary value between them has never been looked at by anyone.
 *
 * The labels describe what a scholar will *see* — how chunky the pixels are —
 * because "48 × 48 logical matrix" is an implementation detail. The hint carries
 * the one consequence that is actually a trade-off.
 */
export interface DensityPreset {
  readonly id: DensityId;
  readonly label: string;
  readonly hint: string;
  readonly resolution: number;
}

export type DensityId = "original" | "chunky" | "balanced" | "detailed" | "finest";

export const DENSITY_PRESETS: readonly DensityPreset[] = [
  {
    id: "chunky",
    label: "Chunky",
    hint: "Biggest pixels, boldest shapes",
    resolution: 32,
  },
  {
    id: "balanced",
    label: "Balanced",
    hint: "Larger pixels, fewer details",
    resolution: 40,
  },
  {
    id: "detailed",
    label: "Detailed",
    hint: "Finer pixels, more definition",
    resolution: 48,
  },
  {
    id: "finest",
    label: "Finest",
    hint: "Smallest pixels, most detail",
    resolution: 64,
  },
];

export const DEFAULT_DENSITY_ID: DensityId = "detailed";

/** The resolution for a stored density id, falling back to the default. */
export function resolutionForDensity(id: string | null | undefined, authoredGrid?: number): number {
  if (authoredGrid && (id === "original" || !id)) return authoredGrid;
  const preset = DENSITY_PRESETS.find((entry) => entry.id === id);
  if (preset) return preset.resolution;
  return (
    DENSITY_PRESETS.find((entry) => entry.id === DEFAULT_DENSITY_ID)
      ?.resolution ?? 48
  );
}

/** The preset id for a stored resolution, for older configurations. */
export function densityIdForResolution(resolution: number): DensityId {
  const preset = DENSITY_PRESETS.find(
    (entry) => entry.resolution === resolution,
  );
  return preset?.id ?? DEFAULT_DENSITY_ID;
}
