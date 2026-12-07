// The Sylf mark: a sprout holding one point of light. The point is the theme's Marker, so the mark wears the personality.
export function SylfMark({ size = 24, color }: { size?: number; color?: string }) {
  const ink = color ?? "var(--aloft-ink)";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M12 21V11.5" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 13.5C7 13.5 3.8 10.4 3 5.5c5 .2 8.4 3 9 8Z" fill={ink} />
      <path d="M12 10.5c.4-4.3 3.2-7.1 9-7.8-.3 5.1-3.6 8-9 7.8Z" stroke={ink} strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="15.6" y="15.6" width="3.2" height="3.2" rx="var(--aloft-mark-rx, 1.6)" fill="var(--aloft-accent-mote)" style={{ transformBox: "fill-box", transformOrigin: "center", rotate: "var(--aloft-marker-rotate)" }} />
    </svg>
  );
}
