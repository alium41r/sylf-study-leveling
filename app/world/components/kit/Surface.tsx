import type { ComponentPropsWithRef, ElementType } from "react";
import styles from "./kit.module.css";

export interface SurfaceProps extends ComponentPropsWithRef<"div"> {
  as?: ElementType;
  tone?: "plain" | "caution" | "critical";
}

/**
 * World's floating surface. It is built from Aloft's tokens but is not one of the site's glass classes, so the SVG lens
 * never attaches over a canvas that repaints every frame. Pass data-solid to skip the blur.
 */
export function Surface({ as: Tag = "div", tone = "plain", className, ...rest }: SurfaceProps) {
  return <Tag className={className ? `${styles.surface} ${className}` : styles.surface} data-tone={tone} {...rest} />;
}
