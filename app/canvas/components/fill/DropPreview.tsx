import type { Rect } from "@/lib/workspace/canvas";
import styles from "./Fill.module.css";

/** The wash shown over the tile (or half of it) a tool would land on while it is dragged by its title bar. */
export function DropPreview({ rect }: { rect: Rect }) {
  return <div aria-hidden className={styles.preview} style={{ transform: `translate3d(${rect.x + 4}px, ${rect.y + 4}px, 0)`, width: Math.max(0, rect.width - 8), height: Math.max(0, rect.height - 8) }} />;
}
