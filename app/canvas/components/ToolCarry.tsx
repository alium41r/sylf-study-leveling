"use client";
// The ghost of a tool carried out of the Command Center. Its position is written straight to the DOM by CanvasScreen's ToolDrag.
import { forwardRef } from "react";
import { TOOLS, type ToolId } from "@/lib/workspace/tools";
import { Icon, Plane, TOOL_ICONS, Text } from "./ui";
import styles from "./CanvasScreen.module.css";

export const ToolCarry = forwardRef<HTMLDivElement, { tool: ToolId; control: number }>(function ToolCarry({ tool, control }, ref) {
  return (
    <div ref={ref} className={styles.carry} aria-hidden data-testid="workspace-carry">
      <Plane level="float" radius="md" className={styles.carryPlane} style={{ minHeight: control }}>
        <Icon name={TOOL_ICONS[tool]} active />
        <Text variant="label">{TOOLS[tool].label}</Text>
      </Plane>
    </div>
  );
});
