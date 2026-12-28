"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  Flame,
  LayoutGrid,
} from "lucide-react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useTransform,
} from "framer-motion";
import {
  MOTION_DURATION,
  MOTION_SPRING,
  backdropVariants,
} from "@/lib/motion";
import {
  clampChannelsWidth,
  getWidgetsInSlot,
  type SlotId,
  type WidgetId,
} from "@/lib/social-rooms";
import { useSocialRooms } from "./SocialRoomsContext";
import {
  ClassicLeftRail,
  HoverTuckWrapper,
  SylfMark,
  renderPerimeterWidget,
} from "./RoomsWidgets";
import {
  ArrangeDropZones,
  ArrangeOverlay,
  ArrangeSeamPill,
  ArrangeWidgetFrame,
  useArrangeDragController,
} from "./ArrangeOverlay";
import { MobileSocialHub } from "./MobileSocialHub";
import { useSuperSimple } from "@/app/components/super-simple";
import styles from "./RoomsShell.module.css";

export interface RoomsShellProps {
  channelsNode: ReactNode | ((opts: { compact: boolean }) => ReactNode);
  stageNode: ReactNode;
  sidePanelNode?: ReactNode;
  modalsNode?: ReactNode;
  stageTitle?: string;
  isLoading?: boolean;
}

type PerimeterWidgetId = "dock" | "you" | "search" | "nowBox";

function isPerimeterWidget(id: WidgetId): id is PerimeterWidgetId {
  return id === "dock" || id === "you" || id === "search" || id === "nowBox";
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    useCallback(
      (onStoreChange) => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
          return () => {};
        }
        const mq = window.matchMedia(query);
        mq.addEventListener("change", onStoreChange);
        return () => mq.removeEventListener("change", onStoreChange);
      },
      [query]
    ),
    () =>
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia(query).matches
        : false,
    () => false
  );
}

export function RoomsShell({
  channelsNode,
  stageNode,
  sidePanelNode,
  modalsNode,
  stageTitle = "Messages",
  isLoading = false,
}: RoomsShellProps) {
  const {
    arrange,
    arrangeActive,
    setArrangeActive,
    setChannelsWidth,
    appearanceVars,
    isPageVisible,
    toggleWidget,
    mobileScreen,
    returnToMobileBrowse,
    hasSwipeableChat,
    prepareMobileSwipeChat,
    openSwipeTargetChat,
    focusPartyView,
    hasActiveParty,
  } = useSocialRooms();
  const { simple } = useSuperSimple();

  const isMobile = useMediaQuery("(max-width: 767px)");
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  // Toggle document.documentElement.dataset.socialChatActive when in mobile full-screen chat
  useEffect(() => {
    if (!isMobile || mobileScreen !== "chat") {
      delete document.documentElement.dataset.socialChatActive;
      return;
    }
    document.documentElement.dataset.socialChatActive = "true";
    return () => {
      delete document.documentElement.dataset.socialChatActive;
    };
  }, [isMobile, mobileScreen]);

  // ─── Mobile Interactive Drag-to-Enter / Drag-to-Back & Tap Transitions ───
  const mobileViewportRef = useRef<HTMLDivElement>(null);
  const browseLayerRef = useRef<HTMLDivElement>(null);
  const chatLayerRef = useRef<HTMLDivElement>(null);
  const progressMV = useMotionValue(mobileScreen === "chat" ? 1 : 0);
  const browseX = useTransform(progressMV, (p) => `${-p * 24}%`);
  const browseDimOpacity = useTransform(progressMV, (p) => p * 0.28);
  const chatX = useTransform(progressMV, (p) => `${(1 - p) * 100}%`);
  const chatEdgeShadowOpacity = useTransform(progressMV, [0, 0.04, 0.96, 1], [0, 1, 1, 0]);

  const isDraggingRef = useRef(false);
  const mobileScreenRef = useRef(mobileScreen);
  const activeAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const dragStateRef = useRef<{
    mode: "enter" | "back" | null;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    prevX: number;
    prevTime: number;
    target: EventTarget | null;
    lockedOut: boolean;
  } | null>(null);

  useEffect(() => {
    mobileScreenRef.current = mobileScreen;
  }, [mobileScreen]);

  // Animate tap push / pop transitions when mobileScreen changes without drag
  useEffect(() => {
    if (!isMobile || isDraggingRef.current) return;

    const dur = reducedMotion ? 0.01 : 0.26;
    const ease = [0.22, 1, 0.36, 1] as const;

    if (mobileScreen === "chat") {
      if (browseLayerRef.current) {
        browseLayerRef.current.style.visibility = "visible";
        browseLayerRef.current.style.pointerEvents = "none";
      }
      if (chatLayerRef.current) {
        chatLayerRef.current.style.visibility = "visible";
        chatLayerRef.current.style.pointerEvents = "auto";
      }
      activeAnimRef.current?.stop();
      if (progressMV.get() < 0.999) {
        activeAnimRef.current = animate(progressMV, 1, {
          type: "tween",
          duration: dur,
          ease,
        });
        activeAnimRef.current.then(() => {
          if (mobileScreenRef.current === "chat" && !isDraggingRef.current && browseLayerRef.current) {
            browseLayerRef.current.style.visibility = "hidden";
          }
        });
      } else {
        progressMV.set(1);
        if (browseLayerRef.current) {
          browseLayerRef.current.style.visibility = "hidden";
        }
      }
    } else {
      if (browseLayerRef.current) {
        browseLayerRef.current.style.visibility = "visible";
        browseLayerRef.current.style.pointerEvents = "auto";
      }
      activeAnimRef.current?.stop();
      if (progressMV.get() > 0.001) {
        if (chatLayerRef.current) {
          chatLayerRef.current.style.visibility = "visible";
          chatLayerRef.current.style.pointerEvents = "none";
        }
        activeAnimRef.current = animate(progressMV, 0, {
          type: "tween",
          duration: dur,
          ease,
        });
        activeAnimRef.current.then(() => {
          if (mobileScreenRef.current === "browse" && !isDraggingRef.current && chatLayerRef.current) {
            chatLayerRef.current.style.visibility = "hidden";
          }
        });
      } else {
        progressMV.set(0);
        if (chatLayerRef.current) {
          chatLayerRef.current.style.visibility = "hidden";
          chatLayerRef.current.style.pointerEvents = "none";
        }
      }
    }
  }, [isMobile, mobileScreen, progressMV, reducedMotion]);

  const isInsideHorizontalScroll = useCallback(
    (target: EventTarget | null, stopAt: HTMLElement | null, edgeSwipe: boolean): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.closest("[data-horizontal-scroll]")) return true;
      if (edgeSwipe) return false;
      let el: HTMLElement | null = target;
      while (el && el !== stopAt) {
        if (el.isContentEditable) return true;
        const tag = el.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
        const ox = window.getComputedStyle(el).overflowX;
        if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth + 2) {
          return true;
        }
        el = el.parentElement;
      }
      return false;
    },
    []
  );

  const handleMobileTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (arrange.widgets.sidePanel.visible && sidePanelNode) {
        dragStateRef.current = null;
        return;
      }
      if (
        e.target instanceof HTMLElement &&
        (e.target.closest("input, textarea, select, [contenteditable='true']") !== null)
      ) {
        dragStateRef.current = null;
        return;
      }
      const touch = e.touches[0];
      if (!touch) {
        dragStateRef.current = null;
        return;
      }
      const now = performance.now();
      dragStateRef.current = {
        mode: null,
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastTime: now,
        prevX: touch.clientX,
        prevTime: now,
        target: e.target,
        lockedOut: false,
      };
    },
    [arrange.widgets.sidePanel.visible, sidePanelNode]
  );

  const handleMobileTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag || drag.lockedOut) return;
      const touch = e.touches[0];
      if (!touch) return;

      const dx = touch.clientX - drag.startX;
      const dy = touch.clientY - drag.startY;

      if (drag.mode === null) {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx) * 0.9) {
          drag.lockedOut = true;
          return;
        }
        if (mobileScreenRef.current === "browse") {
          if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
            if (
              !hasSwipeableChat ||
              isInsideHorizontalScroll(drag.target, mobileViewportRef.current, false)
            ) {
              drag.lockedOut = true;
              return;
            }
            drag.mode = "enter";
            isDraggingRef.current = true;
            activeAnimRef.current?.stop();
            prepareMobileSwipeChat();
            if (browseLayerRef.current) {
              browseLayerRef.current.style.visibility = "visible";
              browseLayerRef.current.style.pointerEvents = "none";
            }
            if (chatLayerRef.current) {
              chatLayerRef.current.style.visibility = "visible";
              chatLayerRef.current.style.pointerEvents = "none";
            }
          }
        } else if (dx > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          const isLeftEdge = drag.startX <= 40;
          if (isInsideHorizontalScroll(drag.target, mobileViewportRef.current, isLeftEdge)) {
            drag.lockedOut = true;
            return;
          }
          drag.mode = "back";
          isDraggingRef.current = true;
          activeAnimRef.current?.stop();
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          if (browseLayerRef.current) {
            browseLayerRef.current.style.visibility = "visible";
            browseLayerRef.current.style.pointerEvents = "none";
          }
          if (chatLayerRef.current) {
            chatLayerRef.current.style.visibility = "visible";
            chatLayerRef.current.style.pointerEvents = "none";
          }
        }
      }

      if (drag.mode === null) return;

      const now = performance.now();
      if (now - drag.lastTime > 12) {
        drag.prevX = drag.lastX;
        drag.prevTime = drag.lastTime;
        drag.lastX = touch.clientX;
        drag.lastTime = now;
      }

      const width = mobileViewportRef.current?.clientWidth || window.innerWidth || 390;
      if (drag.mode === "enter") {
        const progress = Math.max(0, Math.min(1, -dx / width));
        progressMV.set(progress);
      } else {
        const backProgress = Math.max(0, Math.min(1, dx / width));
        progressMV.set(1 - backProgress);
      }
    },
    [hasSwipeableChat, isInsideHorizontalScroll, prepareMobileSwipeChat, progressMV]
  );

  const handleMobileTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      dragStateRef.current = null;
      if (!drag || !drag.mode) return;

      const touch = e.changedTouches[0];
      const endX = touch ? touch.clientX : drag.lastX;
      const now = performance.now();
      const dt = Math.max(1, now - drag.prevTime);
      const vx = (endX - drag.prevX) / dt;
      const currentP = progressMV.get();
      const dur = reducedMotion ? 0.01 : 0.26;
      const ease = [0.22, 1, 0.36, 1] as const;

      if (drag.mode === "enter") {
        const shouldEnter = currentP > 0.28 || -vx > 0.35;
        const targetP = shouldEnter ? 1 : 0;
        activeAnimRef.current?.stop();
        activeAnimRef.current = animate(
          progressMV,
          targetP,
          shouldEnter
            ? { type: "tween", duration: dur, ease }
            : reducedMotion
              ? { duration: 0.01 }
              : MOTION_SPRING.snappy
        );
        activeAnimRef.current.then(() => {
          isDraggingRef.current = false;
          if (shouldEnter) {
            openSwipeTargetChat();
            if (browseLayerRef.current) {
              browseLayerRef.current.style.visibility = "hidden";
              browseLayerRef.current.style.pointerEvents = "none";
            }
            if (chatLayerRef.current) {
              chatLayerRef.current.style.visibility = "visible";
              chatLayerRef.current.style.pointerEvents = "auto";
            }
          } else {
            if (browseLayerRef.current) {
              browseLayerRef.current.style.visibility = "visible";
              browseLayerRef.current.style.pointerEvents = "auto";
            }
            if (chatLayerRef.current) {
              chatLayerRef.current.style.visibility = "hidden";
              chatLayerRef.current.style.pointerEvents = "none";
            }
          }
        });
      } else {
        const backProgress = 1 - currentP;
        const shouldReturn = backProgress > 0.28 || vx > 0.35;
        const targetP = shouldReturn ? 0 : 1;
        activeAnimRef.current?.stop();
        activeAnimRef.current = animate(
          progressMV,
          targetP,
          shouldReturn
            ? { type: "tween", duration: dur, ease }
            : reducedMotion
              ? { duration: 0.01 }
              : MOTION_SPRING.snappy
        );
        activeAnimRef.current.then(() => {
          isDraggingRef.current = false;
          if (shouldReturn) {
            returnToMobileBrowse();
            if (browseLayerRef.current) {
              browseLayerRef.current.style.visibility = "visible";
              browseLayerRef.current.style.pointerEvents = "auto";
            }
            if (chatLayerRef.current) {
              chatLayerRef.current.style.visibility = "hidden";
              chatLayerRef.current.style.pointerEvents = "none";
            }
          } else {
            if (browseLayerRef.current) {
              browseLayerRef.current.style.visibility = "hidden";
              browseLayerRef.current.style.pointerEvents = "none";
            }
            if (chatLayerRef.current) {
              chatLayerRef.current.style.visibility = "visible";
              chatLayerRef.current.style.pointerEvents = "auto";
            }
          }
        });
      }
    },
    [openSwipeTargetChat, progressMV, reducedMotion, returnToMobileBrowse]
  );

  // ─── Resize Handle between Channels and Stage ───────────────────────────
  const [resizing, setResizing] = useState(false);
  const resizeStartRef = useRef<{ x: number; width: number; invert: boolean } | null>(null);

  const channelsOnRight = arrange.widgets.channels.slot.startsWith("right-");
  const sidePanelOnLeft = arrange.widgets.sidePanel.slot.startsWith("left-");

  const startResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (arrangeActive) return;
      e.preventDefault();
      resizeStartRef.current = {
        x: e.clientX,
        width: arrange.channelsWidth,
        invert: channelsOnRight,
      };
      setResizing(true);
    },
    [arrangeActive, arrange.channelsWidth, channelsOnRight]
  );

  useEffect(() => {
    if (!resizing) return;
    const onMove = (e: PointerEvent) => {
      const start = resizeStartRef.current;
      if (!start) return;
      const dx = e.clientX - start.x;
      const next = start.invert ? start.width - dx : start.width + dx;
      setChannelsWidth(clampChannelsWidth(next));
    };
    const onUp = () => {
      resizeStartRef.current = null;
      setResizing(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [resizing, setChannelsWidth]);

  // ─── Arrange Mode Refs & Seam Geometry ──────────────────────────────────
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const centerWorkspaceRef = useRef<HTMLDivElement>(null);
  const channelsRef = useRef<HTMLDivElement>(null);
  const sidePanelRef = useRef<HTMLDivElement>(null);

  const { dragState, anchorRect, startPointerInteraction, inspectWidget } =
    useArrangeDragController(stageContainerRef);

  const [seamPositions, setSeamPositions] = useState<{
    channelsSeamLeft: number | null;
    sidePanelSeamLeft: number | null;
    channelsBox: { left: number; bottom: number; width: number } | null;
  }>({ channelsSeamLeft: null, sidePanelSeamLeft: null, channelsBox: null });

  const channelsCompact = arrange.widgets.channels.size === "compact";
  const resolvedChannelsWidth = channelsCompact ? 64 : arrange.channelsWidth;
  const resolvedSidePanelWidth = arrange.widgets.sidePanel.size === "compact" ? 220 : 280;

  useLayoutEffect(() => {
    if (!arrangeActive) return;
    const measure = () => {
      const ws = centerWorkspaceRef.current;
      const stageEl = stageContainerRef.current;
      const ch = channelsRef.current;
      const sp = sidePanelRef.current;

      let channelsSeamLeft: number | null = null;
      let sidePanelSeamLeft: number | null = null;
      let channelsBox: { left: number; bottom: number; width: number } | null = null;

      if (ws) {
        const wsRect = ws.getBoundingClientRect();
        const scale = ws.offsetWidth > 0 ? wsRect.width / ws.offsetWidth : 1;
        const safeScale = scale > 0.1 ? scale : 1;

        if (ch) {
          const chRect = ch.getBoundingClientRect();
          channelsSeamLeft = channelsOnRight
            ? Math.round((chRect.left - wsRect.left) / safeScale) - (arrange.panels === "apart" ? 6 : 0)
            : Math.round((chRect.right - wsRect.left) / safeScale) + (arrange.panels === "apart" ? 6 : 0);
        }

        if (sp) {
          const spRect = sp.getBoundingClientRect();
          sidePanelSeamLeft = sidePanelOnLeft
            ? Math.round((spRect.right - wsRect.left) / safeScale) + (arrange.panels === "apart" ? 6 : 0)
            : Math.round((spRect.left - wsRect.left) / safeScale) - (arrange.panels === "apart" ? 6 : 0);
        }
      }

      if (stageEl && ch) {
        const stageRect = stageEl.getBoundingClientRect();
        const chRect = ch.getBoundingClientRect();
        const scale = stageEl.offsetWidth > 0 ? stageRect.width / stageEl.offsetWidth : 1;
        const safeScale = scale > 0.1 ? scale : 1;
        channelsBox = {
          left: Math.round((chRect.left - stageRect.left) / safeScale),
          bottom: Math.round((stageRect.bottom - chRect.bottom) / safeScale),
          width: Math.round(chRect.width / safeScale),
        };
      }

      setSeamPositions({ channelsSeamLeft, sidePanelSeamLeft, channelsBox });
    };

    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && centerWorkspaceRef.current) ro.observe(centerWorkspaceRef.current);
    if (ro && channelsRef.current) ro.observe(channelsRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [
    arrangeActive,
    arrange.panels,
    arrange.channelsWidth,
    arrange.widgets.channels.visible,
    arrange.widgets.channels.size,
    arrange.widgets.sidePanel.visible,
    channelsOnRight,
    sidePanelOnLeft,
  ]);

  const renderSlotWidgets = useCallback(
    (slot: SlotId, direction: "horizontal" | "vertical") => {
      const ids = getWidgetsInSlot(arrange, slot).filter(isPerimeterWidget);
      if (ids.length === 0) return null;
      return (
        <div
          className={`${styles.slotGroup} ${
            direction === "vertical" ? styles.slotVertical : styles.slotHorizontal
          }`}
        >
          {ids.map((widgetId) => {
            const cfg = arrange.widgets[widgetId];
            return (
              <HoverTuckWrapper key={widgetId} config={cfg} arrangeActive={arrangeActive}>
                <ArrangeWidgetFrame
                  widgetId={widgetId}
                  onPointerStart={(id, e) => startPointerInteraction(id, e, false)}
                  onInspect={inspectWidget}
                >
                  {renderPerimeterWidget(widgetId, cfg)}
                </ArrangeWidgetFrame>
              </HoverTuckWrapper>
            );
          })}
        </div>
      );
    },
    [arrange, arrangeActive, startPointerInteraction, inspectWidget]
  );

  const renderedChannels = useMemo(
    () =>
      typeof channelsNode === "function"
        ? channelsNode({ compact: !isMobile && arrange.mode === "rooms" && channelsCompact })
        : channelsNode,
    [channelsNode, isMobile, arrange.mode, channelsCompact]
  );

  const channelBottomWidgets = useMemo(
    () => getWidgetsInSlot(arrange, "channel-bottom").filter(isPerimeterWidget),
    [arrange]
  );

  const hasTopSlots =
    getWidgetsInSlot(arrange, "top-left").some(isPerimeterWidget) ||
    getWidgetsInSlot(arrange, "top-middle").some(isPerimeterWidget) ||
    getWidgetsInSlot(arrange, "top-right").some(isPerimeterWidget);

  const hasLeftEdgeSlots =
    getWidgetsInSlot(arrange, "left-top").some(isPerimeterWidget) ||
    getWidgetsInSlot(arrange, "left-middle").some(isPerimeterWidget) ||
    getWidgetsInSlot(arrange, "left-bottom").some(isPerimeterWidget);

  const hasRightEdgeSlots =
    getWidgetsInSlot(arrange, "right-top").some(isPerimeterWidget) ||
    getWidgetsInSlot(arrange, "right-middle").some(isPerimeterWidget) ||
    getWidgetsInSlot(arrange, "right-bottom").some(isPerimeterWidget);

  const hasBottomSlots =
    getWidgetsInSlot(arrange, "bottom-left").some(isPerimeterWidget) ||
    getWidgetsInSlot(arrange, "bottom-middle").some(isPerimeterWidget) ||
    getWidgetsInSlot(arrange, "bottom-right").some(isPerimeterWidget);

  const classicLike = arrange.mode === "classic" || simple;
  const channelsVisible = simple || arrange.widgets.channels.visible;
  const sidePanelVisible = !simple && arrange.widgets.sidePanel.visible && Boolean(sidePanelNode);
  const isJoined = arrange.panels === "joined";

  // ─── Channels & SidePanel Blocks (shared between Classic and Rooms) ─────
  const channelsElement = channelsVisible ? (
    <div
      ref={channelsRef}
      className={`${styles.channelsPanelWrap} ${
        classicLike || isJoined
          ? styles.channelsPanelJoined
          : styles.channelsPanelApart
      }`}
      style={{
        width: `${classicLike ? arrange.channelsWidth : resolvedChannelsWidth}px`,
        borderRight: channelsOnRight && (isJoined || classicLike) ? "none" : undefined,
        borderLeft: channelsOnRight && (isJoined || classicLike) ? "1px solid var(--sr-line)" : undefined,
      }}
    >
      <HoverTuckWrapper
        config={arrange.widgets.channels}
        arrangeActive={arrangeActive}
        className={styles.hoverTuckFill}
      >
        <ArrangeWidgetFrame
          widgetId="channels"
          fillHeight
          onPointerStart={(id, e) => startPointerInteraction(id, e, false)}
          onInspect={inspectWidget}
        >
          <div className={styles.channelsBody} style={{ height: "100%" }}>
            <div style={{ flex: "1 1 auto", minHeight: 0, display: "flex", flexDirection: "column" }}>
              {renderedChannels}
            </div>
            {channelBottomWidgets.length > 0 && arrange.mode === "rooms" && (
              <div className={styles.channelBottomSlot}>
                {channelBottomWidgets.map((wid) => {
                  const cfg = arrange.widgets[wid];
                  return (
                    <ArrangeWidgetFrame
                      key={wid}
                      widgetId={wid}
                      onPointerStart={(id, e) => startPointerInteraction(id, e, false)}
                      onInspect={inspectWidget}
                    >
                      {renderPerimeterWidget(wid, cfg)}
                    </ArrangeWidgetFrame>
                  );
                })}
              </div>
            )}
          </div>
        </ArrangeWidgetFrame>
      </HoverTuckWrapper>
    </div>
  ) : null;

  const resizeHandleEl =
    channelsVisible && !channelsCompact ? (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize channels sidebar"
        onPointerDown={startResize}
        className={`${styles.resizeHandle} ${resizing ? styles.resizeHandleActive : ""}`}
      />
    ) : null;

  const sidePanelElement = sidePanelVisible ? (
    <div
      ref={sidePanelRef}
      className={`${styles.sidePanelWrap} ${
        classicLike || isJoined
          ? styles.sidePanelJoined
          : styles.sidePanelApart
      }`}
      style={{
        width: `${resolvedSidePanelWidth}px`,
        borderLeft: sidePanelOnLeft && (isJoined || classicLike) ? "none" : undefined,
        borderRight: sidePanelOnLeft && (isJoined || classicLike) ? "1px solid var(--sr-line)" : undefined,
      }}
    >
      <HoverTuckWrapper
        config={arrange.widgets.sidePanel}
        arrangeActive={arrangeActive}
        className={styles.hoverTuckFill}
      >
        <ArrangeWidgetFrame
          widgetId="sidePanel"
          fillHeight
          onPointerStart={(id, e) => startPointerInteraction(id, e, false)}
          onInspect={inspectWidget}
        >
          <div className={styles.sidePanelInner}>
            {sidePanelNode}
          </div>
        </ArrangeWidgetFrame>
      </HoverTuckWrapper>
    </div>
  ) : null;

  const stageElement = (
    <section
      aria-label={stageTitle}
      className={`${styles.stagePanelWrap} ${
        classicLike || isJoined
          ? styles.stagePanelJoined
          : styles.stagePanelApart
      }`}
    >
      {stageNode}
    </section>
  );

  // ─── Mobile Shell (< 768px) ─────────────────────────────────────────────
  if (isMobile) {
    return (
      <div
        data-social-rooms-root="true"
        data-motion={isPageVisible ? "on" : "off"}
        data-aloft-motion-reduced={reducedMotion ? "true" : "false"}
        style={appearanceVars as React.CSSProperties}
        className={styles.root}
      >
        <div
          ref={mobileViewportRef}
          className={styles.mobileViewport}
          onTouchStart={handleMobileTouchStart}
          onTouchMove={handleMobileTouchMove}
          onTouchEnd={handleMobileTouchEnd}
          onTouchCancel={handleMobileTouchEnd}
        >
          {/* Browse Hub Layer */}
          <motion.div
            ref={browseLayerRef}
            aria-hidden={mobileScreen === "chat"}
            className={styles.mobileShellLayer}
            style={{ x: browseX }}
          >
            <MobileSocialHub isLoading={isLoading} />
            <motion.div
              aria-hidden="true"
              className={styles.mobileBrowseDim}
              style={{ opacity: browseDimOpacity }}
            />
          </motion.div>

          {/* Active Chat Layer */}
          <motion.div
            ref={chatLayerRef}
            aria-hidden={mobileScreen === "browse"}
            className={styles.mobileChatLayer}
            style={{ x: chatX }}
          >
            <motion.div
              aria-hidden="true"
              className={styles.mobileChatEdgeShadow}
              style={{ opacity: chatEdgeShadowOpacity }}
            />
            {focusPartyView && (
              <header className={styles.mobileFocusHeader}>
                <button
                  type="button"
                  aria-label="Back to browse"
                  className={styles.mobileBackBtn}
                  onClick={returnToMobileBrowse}
                >
                  <ArrowLeft size={20} />
                </button>
                <Flame
                  size={18}
                  style={hasActiveParty ? { color: "var(--sr-accent-ink)" } : undefined}
                />
                <span style={{ fontWeight: 700, fontSize: 16 }}>Focus Room</span>
              </header>
            )}

            <div className={styles.mobileStageWrap}>{stageNode}</div>

            <AnimatePresence>
              {sidePanelVisible && (
                <>
                  <motion.div
                    key="mobile-side-backdrop"
                    aria-hidden="true"
                    className={styles.mobileSideSheetBackdrop}
                    variants={backdropVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    transition={{ duration: reducedMotion ? 0.01 : MOTION_DURATION.fast }}
                    onClick={() => toggleWidget("sidePanel", false)}
                  />
                  <motion.div
                    key="mobile-side-sheet"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Channel members and details"
                    className={styles.mobileSideSheet}
                    initial={{ x: "100%" }}
                    animate={{
                      x: 0,
                      transition: reducedMotion ? { duration: 0.01 } : MOTION_SPRING.drawer,
                    }}
                    exit={{
                      x: "100%",
                      transition: {
                        duration: reducedMotion ? 0.01 : MOTION_DURATION.fast,
                        ease: "easeIn",
                      },
                    }}
                  >
                    {sidePanelNode}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </motion.div>
        </div>

        {modalsNode}
      </div>
    );
  }

  // ─── Desktop Classic Layout ─────────────────────────────────────────────
  if (classicLike && !arrangeActive) {
    return (
      <div
        data-social-rooms-root="true"
        data-motion={isPageVisible ? "on" : "off"}
        data-aloft-motion-reduced={reducedMotion ? "true" : "false"}
        style={appearanceVars as React.CSSProperties}
        className={styles.root}
      >
        <div className={styles.classicShell}>
          <header className={styles.classicTitleStrip}>
            <div />
            <div className={styles.classicTitleCenter}>
              <SylfMark size={15} />
              <span>{stageTitle}</span>
            </div>
            <div className={styles.classicTitleActions}>
              {!simple && (
                <button
                  type="button"
                  className={styles.arrangeTriggerPill}
                  style={{ height: 22, fontSize: 11, padding: "0 9px" }}
                  onClick={() => {
                    setArrangeActive(true);
                  }}
                >
                  <LayoutGrid size={12} />
                  <span>Arrange</span>
                </button>
              )}
            </div>
          </header>

          <div className={styles.classicBody}>
            <ClassicLeftRail />
            <div className={styles.classicWorkspace}>
              {channelsElement}
              {resizeHandleEl}
              {stageElement}
              {sidePanelElement}
            </div>
          </div>
        </div>

        {modalsNode}
      </div>
    );
  }

  // ─── Desktop Rooms Layout (Default) ─────────────────────────────────────
  return (
    <div
      data-social-rooms-root="true"
      data-motion={isPageVisible ? "on" : "off"}
      data-aloft-motion-reduced={reducedMotion ? "true" : "false"}
      style={appearanceVars as React.CSSProperties}
      className={styles.root}
      aria-busy={isLoading ? "true" : undefined}
    >
      <div
        ref={stageContainerRef}
        className={`${styles.roomsStage} ${arrangeActive ? styles.roomsStageZoomed : ""}`}
      >
        {/* Top Bar Row (SylfMark + Arrange trigger + top-left / top-middle / top-right slots) */}
        {(hasTopSlots || true) && (
          <header className={styles.topBarRow}>
            <div className={styles.topLeftArea}>
              <button
                type="button"
                className={styles.brandMarkBtn}
                title="Sylf Social Rooms"
                aria-label="Toggle layout arrange mode"
                onClick={() => setArrangeActive(!arrangeActive)}
              >
                <SylfMark size={22} />
              </button>

              {!arrangeActive && (
                <button
                  type="button"
                  className={styles.arrangeTriggerPill}
                  onClick={() => setArrangeActive(true)}
                >
                  <LayoutGrid size={13} />
                  <span>Arrange</span>
                </button>
              )}

              {renderSlotWidgets("top-left", "horizontal")}
            </div>

            <div className={styles.topMiddleArea}>
              {renderSlotWidgets("top-middle", "horizontal")}
            </div>

            <div className={styles.topRightArea}>
              {renderSlotWidgets("top-right", "horizontal")}
            </div>
          </header>
        )}

        {/* Middle Row: Left Edge Slots + Center Workspace + Right Edge Slots */}
        <div className={styles.middleBodyRow}>
          {hasLeftEdgeSlots && (
            <div className={styles.edgeColumn}>
              <div className={styles.edgeSectionTop}>
                {renderSlotWidgets("left-top", "vertical")}
              </div>
              <div className={styles.edgeSectionMiddle}>
                {renderSlotWidgets("left-middle", "vertical")}
              </div>
              <div className={styles.edgeSectionBottom}>
                {renderSlotWidgets("left-bottom", "vertical")}
              </div>
            </div>
          )}

          <div
            ref={centerWorkspaceRef}
            className={`${styles.centerWorkspace} ${
              isJoined ? styles.centerWorkspaceJoined : styles.centerWorkspaceApart
            }`}
          >
            {sidePanelOnLeft && sidePanelElement}
            {!channelsOnRight && channelsElement}
            {!channelsOnRight && resizeHandleEl}

            {stageElement}

            {channelsOnRight && resizeHandleEl}
            {channelsOnRight && channelsElement}
            {!sidePanelOnLeft && sidePanelElement}

            {/* Floating Join / Split Seam Pills in Arrange Mode */}
            {arrangeActive &&
              !dragState?.dragging &&
              channelsVisible &&
              seamPositions.channelsSeamLeft !== null && (
                <ArrangeSeamPill leftOffset={seamPositions.channelsSeamLeft} />
              )}
            {arrangeActive &&
              !dragState?.dragging &&
              sidePanelVisible &&
              seamPositions.sidePanelSeamLeft !== null && (
                <ArrangeSeamPill leftOffset={seamPositions.sidePanelSeamLeft} />
              )}
          </div>

          {hasRightEdgeSlots && (
            <div className={styles.edgeColumn}>
              <div className={styles.edgeSectionTop}>
                {renderSlotWidgets("right-top", "vertical")}
              </div>
              <div className={styles.edgeSectionMiddle}>
                {renderSlotWidgets("right-middle", "vertical")}
              </div>
              <div className={styles.edgeSectionBottom}>
                {renderSlotWidgets("right-bottom", "vertical")}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Bar Row */}
        {hasBottomSlots && (
          <footer className={styles.bottomBarRow}>
            <div className={styles.bottomLeftArea}>
              {renderSlotWidgets("bottom-left", "horizontal")}
            </div>
            <div className={styles.bottomMiddleArea}>
              {renderSlotWidgets("bottom-middle", "horizontal")}
            </div>
            <div className={styles.bottomRightArea}>
              {renderSlotWidgets("bottom-right", "horizontal")}
            </div>
          </footer>
        )}

        {/* Active Drag Drop Zones inside Scaled Frame */}
        <ArrangeDropZones
          dragState={dragState}
          channelsBox={seamPositions.channelsBox}
        />
      </div>

      {/* Floating Arrange Controls, Tray, Ghost & Inspector */}
      <ArrangeOverlay
        dragState={dragState}
        anchorRect={anchorRect}
        onStartPointer={startPointerInteraction}
      />

      {modalsNode}
    </div>
  );
}
