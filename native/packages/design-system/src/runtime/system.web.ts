import { useEffect, useState } from "react";

function useMediaQuery(media: string) {
  const [matches, setMatches] = useState(() => typeof matchMedia === "function" && matchMedia(media).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const query = matchMedia(media);
    const onChange = () => setMatches(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [media]);
  return matches;
}

export const useSystemContrast = () => useMediaQuery("(prefers-contrast: more)");

/** macOS and Windows "reduce transparency", which Chromium reports through prefers-reduced-transparency. */
export const useSystemTransparency = () => useMediaQuery("(prefers-reduced-transparency: reduce)");

export function applyRootBackground(color: string) { if (typeof document !== "undefined") document.body.style.backgroundColor = color; }
