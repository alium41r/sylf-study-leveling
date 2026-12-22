// The only door to the 3D code, opened after the person presses Enter.
export async function loadEngine() {
  return (await import("@/lib/world/engine")).createWorldEngine;
}
