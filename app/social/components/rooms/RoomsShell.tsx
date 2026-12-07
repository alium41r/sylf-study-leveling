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
  Flame,
  LayoutGrid,
  Menu,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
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
    mobileDrawerOpen,
    setMobileDrawerOpen,
    openFriendsView,
    openFocusPartyView,
    setQuickSearchOpen,
    openSettings,
    activeView,
    focusPartyView,
    hasActiveParty,
  } = useSocialRooms();

  const isMobile = useMediaQuery("(max-width: 767px)");
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen, setMobileDrawerOpen]);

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

  const channelsVisible = arrange.widgets.channels.visible;
  const sidePanelVisible = arrange.widgets.sidePanel.visible && Boolean(sidePanelNode);
  const isJoined = arrange.panels === "joined";

  // ─── Channels & SidePanel Blocks (shared between Classic and Rooms) ─────
  const channelsElement = channelsVisible ? (
    <div
      ref={channelsRef}
      className={`${styles.channelsPanelWrap} ${
        arrange.mode === "classic" || isJoined
          ? styles.channelsPanelJoined
          : styles.channelsPanelApart
      }`}
      style={{
        width: `${arrange.mode === "classic" ? arrange.channelsWidth : resolvedChannelsWidth}px`,
        borderRight: channelsOnRight && (isJoined || arrange.mode === "classic") ? "none" : undefined,
        borderLeft: channelsOnRight && (isJoined || arrange.mode === "classic") ? "1px solid var(--sr-line)" : undefined,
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
        arrange.mode === "classic" || isJoined
          ? styles.sidePanelJoined
          : styles.sidePanelApart
      }`}
      style={{
        width: `${resolvedSidePanelWidth}px`,
        borderLeft: sidePanelOnLeft && (isJoined || arrange.mode === "classic") ? "none" : undefined,
        borderRight: sidePanelOnLeft && (isJoined || arrange.mode === "classic") ? "1px solid var(--sr-line)" : undefined,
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
    <main
      aria-label={stageTitle}
      className={`${styles.stagePanelWrap} ${
        arrange.mode === "classic" || isJoined
          ? styles.stagePanelJoined
          : styles.stagePanelApart
      }`}
    >
      {stageNode}
    </main>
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
        <div className={styles.mobileShell}>
          <div className={styles.mobileStageWrap}>{stageNode}</div>

          <nav aria-label="Social mobile navigation" className={styles.mobileBottomBar}>
            <button
              type="button"
              className={`${styles.mobileTabBtn} ${
                mobileDrawerOpen ? styles.mobileTabBtnActive : ""
              }`}
              onClick={() => setMobileDrawerOpen(true)}
            >
              <Menu size={18} />
              <span>Rooms</span>
            </button>

            <button
              type="button"
              className={`${styles.mobileTabBtn} ${
                !focusPartyView && activeView.kind === "friends" ? styles.mobileTabBtnActive : ""
              }`}
              onClick={openFriendsView}
            >
              <Users size={18} />
              <span>People</span>
            </button>

            <button
              type="button"
              className={`${styles.mobileTabBtn} ${
                focusPartyView ? styles.mobileTabBtnActive : ""
              }`}
              onClick={openFocusPartyView}
            >
              <Flame
                size={18}
                style={hasActiveParty ? { color: "var(--sr-accent-ink)" } : undefined}
              />
              <span>Party</span>
            </button>

            <button
              type="button"
              className={styles.mobileTabBtn}
              onClick={() => setQuickSearchOpen(true)}
            >
              <Search size={18} />
              <span>Search</span>
            </button>

            <button
              type="button"
              className={styles.mobileTabBtn}
              onClick={() => openSettings("account")}
            >
              <Settings size={18} />
              <span>Settings</span>
            </button>
          </nav>

          {mobileDrawerOpen && (
            <>
              <div
                aria-hidden="true"
                className={styles.mobileDrawerBackdrop}
                onClick={() => setMobileDrawerOpen(false)}
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Channels and direct messages"
                className={styles.mobileDrawerSheet}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    borderBottom: "1px solid var(--sr-line)",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700 }}>
                    <SylfMark size={18} />
                    <span>Channels</span>
                  </span>
                  <button
                    type="button"
                    aria-label="Close channels drawer"
                    onClick={() => setMobileDrawerOpen(false)}
                    style={{
                      width: 44,
                      height: 44,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 10,
                      border: "none",
                      background: "transparent",
                      color: "var(--sr-ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div style={{ flex: "1 1 auto", minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                  {typeof channelsNode === "function"
                    ? channelsNode({ compact: false })
                    : channelsNode}
                </div>
              </div>
            </>
          )}
        </div>

        {modalsNode}
      </div>
    );
  }

  // ─── Desktop Classic Layout ─────────────────────────────────────────────
  if (arrange.mode === "classic" && !arrangeActive) {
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
