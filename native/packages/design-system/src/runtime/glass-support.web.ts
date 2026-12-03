// Desktop (Electron) and web. Chromium blurs the backdrop on the GPU, which is cheap; on a software renderer (GPU
// disabled, blocklisted, remote desktop) the same blur runs on the CPU on every frame, so glass falls back to frosted.
import type { GlassSupport } from "./glass-support";

export type { GlassSupport };

let cached: GlassSupport | undefined;

function softwareRendered(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return true;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(renderer);
  } catch {
    return true;
  }
}

/** Measured once per session: a probe context is created, read and released. */
export function glassSupport(): GlassSupport {
  if (cached) return cached;
  const css = typeof CSS !== "undefined" && typeof CSS.supports === "function" && (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)"));
  cached = css && typeof document !== "undefined" && !softwareRendered() ? "live" : "frosted";
  return cached;
}
