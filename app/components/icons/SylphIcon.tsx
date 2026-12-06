import type { IconProps } from "./SystemIcons";

export interface SylphIconProps extends IconProps {
  /** Icon width and height in pixels (default 16). */
  size?: number;
}

/**
 * Canonical Sylph system currency emblem.
 * Chamfered hexagonal-lozenge token with subtle light-catching facet planes
 * and a floating four-point Sylph core. Uses `currentColor` so semantic theme
 * and currency colors adapt cleanly across light, dark, and custom palettes.
 */
export function SylphIcon({ size = 16, className = "", ...props }: SylphIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-sylph-icon="true"
      {...props}
    >
      {/* Four non-overlapping facet planes for subtle minted depth */}
      <path d="M12 2L3.5 9L12 12Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M12 2L20.5 9L12 12Z" fill="currentColor" fillOpacity="0.12" />
      <path d="M3.5 9V15L12 22V12Z" fill="currentColor" fillOpacity="0.08" />
      <path d="M20.5 9V15L12 22V12Z" fill="currentColor" fillOpacity="0.2" />
      {/* Chamfered token rim */}
      <path
        d="M12 2L20.5 9V15L12 22L3.5 15V9L12 2Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      {/* Floating inner Sylph mote */}
      <path
        d="M12 6.2C12.9 9.2 14.2 10.7 16.6 12C14.2 13.3 12.9 14.8 12 17.8C11.1 14.8 9.8 13.3 7.4 12C9.8 10.7 11.1 9.2 12 6.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

export default SylphIcon;
