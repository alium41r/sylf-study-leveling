// What floating glass can do with the screen behind it on this renderer. Tablets cannot blur what is behind a view
// without drawing that part of the screen again on every frame, so glass there is frosted: opacity, never a live blur.
export type GlassSupport = "live" | "frosted";

export const glassSupport = (): GlassSupport => "frosted";
