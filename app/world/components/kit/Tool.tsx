import type { ComponentPropsWithRef, ReactNode } from "react";
import { IconButton, Marker } from "@/app/components/aloft/ui";
import type { Side } from "./place";
import { Tip } from "./Tip";
import styles from "./kit.module.css";

export interface ToolProps extends Omit<ComponentPropsWithRef<"button">, "children"> {
  label: string;
  shortcut?: string;
  icon: ReactNode;
  pressed?: boolean;
  /** Where the tip opens. */
  side?: Side;
}

/** One icon that does one thing, named by its tip. Pressed shows the Marker, so it never rests on colour alone. */
export function Tool({ label, shortcut, icon, pressed, side, className, ...rest }: ToolProps) {
  return (
    <Tip label={label} shortcut={shortcut} side={side}>
      <IconButton
        label={label}
        title={undefined}
        icon={<>{icon}{pressed ? <Marker className={styles.toolMark} /> : null}</>}
        aria-pressed={pressed}
        aria-keyshortcuts={shortcut}
        className={className ? `${styles.tool} ${className}` : styles.tool}
        {...rest}
      />
    </Tip>
  );
}
