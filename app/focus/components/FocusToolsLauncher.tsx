"use client";

// Phone "Tools" launcher: a bottom sheet with a grid of tools and the session switches (eye comfort, keep awake, low
// power, multi-tool, session controls). The desktop dock pill keeps its own popover.

import React from "react";
import { motion, useDragControls, useReducedMotion, type PanInfo } from "framer-motion";
import { BatteryLow, Eye, EyeOff, Layers, Power, SunDim, X } from "lucide-react";
import { backdropVariants, bottomSheetVariants } from "@/lib/motion";
import type { ToolType } from "./FocusToolsContext";
import type { DimControlProps, KeepAwakeControlProps } from "./FocusToolsDock";
import styles from "./FocusToolsMobile.module.css";

type ToolId = NonNullable<ToolType>;

export interface LauncherItem {
  id: ToolId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface FocusToolsLauncherProps {
  items: LauncherItem[];
  activeTool: ToolType;
  minimizedTools: Partial<Record<ToolId, boolean>>;
  dockedTools: Partial<Record<ToolId, unknown>>;
  onPickTool: (id: ToolId) => void;
  onClose: () => void;
  dimControl?: DimControlProps;
  keepAwakeControl?: KeepAwakeControlProps;
  lowPower: boolean;
  onToggleLowPower: () => void;
  isMultiToolMode: boolean;
  onToggleMulti: () => void;
  isToolbarHidden: boolean;
  onSetToolbarHidden: (hidden: boolean) => void;
}

function SwitchRow({
  icon: Icon,
  label,
  pressed,
  onText,
  offText,
  onClick,
  disabled,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  pressed: boolean;
  onText: string;
  offText: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={styles.row}>
      <Icon size={20} className={styles.rowIcon} />
      <span className={styles.rowText}>{label}</span>
      <button type="button" className={styles.switchBtn} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
        {pressed ? onText : offText}
      </button>
    </div>
  );
}

export default function FocusToolsLauncher({
  items,
  activeTool,
  minimizedTools,
  dockedTools,
  onPickTool,
  onClose,
  dimControl,
  keepAwakeControl,
  lowPower,
  onToggleLowPower,
  isMultiToolMode,
  onToggleMulti,
  isToolbarHidden,
  onSetToolbarHidden,
}: FocusToolsLauncherProps) {
  const reduce = useReducedMotion();
  const controls = useDragControls();
  const onDragEnd = (_e: unknown, info: PanInfo) => {
    if (info.offset.y > 100 || info.velocity.y > 600) onClose();
  };
  return (
    <>
      <motion.div
        className={styles.scrim}
        variants={backdropVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        onClick={onClose}
        aria-hidden="true"
      />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label="Study tools"
        className={styles.sheet}
        data-snap="half"
        style={{ height: "auto", maxHeight: "min(82dvh, var(--sheet-cap))" }}
        variants={reduce ? backdropVariants : bottomSheetVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        drag={reduce ? false : "y"}
        dragControls={controls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.5 }}
        onDragEnd={onDragEnd}
      >
        <div className={styles.grabber} onPointerDown={(e) => controls.start(e)} aria-hidden="true" />
        <div className={styles.header} onPointerDown={(e) => controls.start(e)}>
          <div className={styles.title}>
            <span>Tools</span>
          </div>
          <div className={styles.headerActions} onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => onSetToolbarHidden(!isToolbarHidden)}
              aria-label={isToolbarHidden ? "Show Session Controls" : "Hide Session Controls"}
            >
              {isToolbarHidden ? <Eye size={20} aria-hidden="true" /> : <EyeOff size={20} aria-hidden="true" />}
            </button>
            <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close tools">
              <X size={22} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className={styles.launcherScroll}>
          <div className={styles.toolGrid}>
            {items.map((item) => {
              const Icon = item.icon;
              const minimized = Boolean(minimizedTools[item.id]);
              const docked = Boolean(dockedTools[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={styles.toolCard}
                  data-active={activeTool === item.id || undefined}
                  onClick={() => onPickTool(item.id)}
                >
                  <Icon className={`h-6 w-6 ${styles.toolIcon}`} />
                  <span>
                    <span className={styles.toolName}>{item.label}</span>
                    <span className={styles.toolHint} data-simple-hide>
                      {item.description}
                    </span>
                  </span>
                  {(minimized || docked) && <span className={styles.toolBadge}>{minimized ? "Minimized" : "Docked"}</span>}
                </button>
              );
            })}
          </div>

          <h3 className={styles.sectionLabel}>Session</h3>
          {!isToolbarHidden ? (
            <div className={styles.optionList}>
              {dimControl?.isLightMode && (
                <SwitchRow icon={SunDim} label="Eye Comfort Dim Mode" pressed={dimControl.isDimActive} onText="On" offText="Off" onClick={dimControl.onToggleDim} />
              )}
              {keepAwakeControl && (
                <SwitchRow
                  icon={Power}
                  label="Keep Screen Awake"
                  pressed={keepAwakeControl.isActive}
                  onText="On"
                  offText={keepAwakeControl.isSupported ? "Off" : "N/A"}
                  disabled={!keepAwakeControl.isSupported}
                  onClick={() => void keepAwakeControl.onToggle()}
                />
              )}
              <SwitchRow icon={BatteryLow} label="Low Power" pressed={lowPower} onText="On" offText="Off" onClick={onToggleLowPower} />
              <div className={styles.row}>
                <Layers size={20} className={styles.rowIcon} />
                <span className={styles.rowText}>Multi-Tool Windows</span>
                <button type="button" className={styles.switchBtn} aria-pressed={isMultiToolMode} onClick={onToggleMulti}>
                  {isMultiToolMode ? "MULTI: ON" : "MULTI: OFF"}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className={styles.toolCard} onClick={() => onSetToolbarHidden(false)}>
              <Eye className={`h-6 w-6 ${styles.toolIcon}`} />
              <span className={styles.toolName}>Show Session Controls</span>
            </button>
          )}
          {keepAwakeControl?.error && <p className={styles.note}>{keepAwakeControl.error}</p>}
        </div>
      </motion.section>
    </>
  );
}
