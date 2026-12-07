import type {
  ArrangeState,
  LayoutMode,
  PanelMode,
  PerimeterSlotId,
  PresetId,
  SlotId,
  SlotOrientation,
  WidgetConfig,
  WidgetId,
  WidgetShowMode,
  WidgetSize,
} from "./types";

export const MIN_CHANNELS_WIDTH = 200;
export const MAX_CHANNELS_WIDTH = 360;
export const DEFAULT_CHANNELS_WIDTH = 248;

export const ALL_PERIMETER_SLOTS: readonly PerimeterSlotId[] = [
  "top-left",
  "top-middle",
  "top-right",
  "left-top",
  "left-middle",
  "left-bottom",
  "right-top",
  "right-middle",
  "right-bottom",
  "bottom-left",
  "bottom-middle",
  "bottom-right",
] as const;

export const ALL_SLOTS: readonly SlotId[] = [
  ...ALL_PERIMETER_SLOTS,
  "channel-bottom",
] as const;

export const ALL_WIDGETS: readonly WidgetId[] = [
  "dock",
  "you",
  "channels",
  "sidePanel",
  "search",
  "nowBox",
] as const;

const SLOT_SET = new Set<string>(ALL_SLOTS);
const WIDGET_SET = new Set<string>(ALL_WIDGETS);

export function createDefaultArrangeState(): ArrangeState {
  return {
    mode: "rooms",
    panels: "apart",
    channelsWidth: DEFAULT_CHANNELS_WIDTH,
    widgets: {
      dock: { visible: true, slot: "bottom-middle", order: 0, show: "always", size: "full" },
      you: { visible: true, slot: "top-right", order: 0, show: "always", size: "full" },
      channels: { visible: true, slot: "left-top", order: 0, show: "always", size: "full" },
      sidePanel: { visible: false, slot: "right-top", order: 0, show: "always", size: "full" },
      search: { visible: false, slot: "top-middle", order: 0, show: "always", size: "full" },
      nowBox: { visible: false, slot: "channel-bottom", order: 0, show: "always", size: "full" },
    },
  };
}

export const DEFAULT_ARRANGE_STATE: ArrangeState = createDefaultArrangeState();

interface PresetDefinition {
  dockSlot: SlotId;
  youSlot: SlotId;
  channelsVisible: boolean;
}

export const LAYOUT_PRESETS: Record<PresetId, PresetDefinition> = {
  "dock-below": {
    dockSlot: "bottom-middle",
    youSlot: "top-right",
    channelsVisible: true,
  },
  "dock-left": {
    dockSlot: "left-top",
    youSlot: "top-right",
    channelsVisible: true,
  },
  "top-bar": {
    dockSlot: "top-left",
    youSlot: "top-right",
    channelsVisible: true,
  },
  "chat-only": {
    dockSlot: "bottom-middle",
    youSlot: "top-right",
    channelsVisible: false,
  },
};

export function clampChannelsWidth(width: number): number {
  if (typeof width !== "number" || !Number.isFinite(width)) {
    return DEFAULT_CHANNELS_WIDTH;
  }
  return Math.max(MIN_CHANNELS_WIDTH, Math.min(MAX_CHANNELS_WIDTH, Math.round(width)));
}

export function slotOrientation(slot: SlotId): SlotOrientation {
  if (
    slot === "left-top" ||
    slot === "left-middle" ||
    slot === "left-bottom" ||
    slot === "right-top" ||
    slot === "right-middle" ||
    slot === "right-bottom"
  ) {
    return "vertical";
  }
  return "horizontal";
}

const SLOT_LABEL_PARTS: Record<PerimeterSlotId, [string, string]> = {
  "top-left": ["Top bar", "left"],
  "top-middle": ["Top bar", "middle"],
  "top-right": ["Top bar", "right"],
  "left-top": ["Left edge", "top"],
  "left-middle": ["Left edge", "middle"],
  "left-bottom": ["Left edge", "bottom"],
  "right-top": ["Right edge", "top"],
  "right-middle": ["Right edge", "middle"],
  "right-bottom": ["Right edge", "bottom"],
  "bottom-left": ["Bottom bar", "left"],
  "bottom-middle": ["Bottom bar", "middle"],
  "bottom-right": ["Bottom bar", "right"],
};

export function slotLabel(slot: SlotId, style: "comma" | "dot" = "comma"): string {
  if (slot === "channel-bottom") {
    return "Bottom of the channel list";
  }
  const [region, position] = SLOT_LABEL_PARTS[slot];
  return style === "dot" ? `${region} · ${position}` : `${region}, ${position}`;
}

export function isSlotAllowedForWidget(widgetId: WidgetId, slot: SlotId): boolean {
  if (!SLOT_SET.has(slot) || !WIDGET_SET.has(widgetId)) {
    return false;
  }
  if (slot === "channel-bottom") {
    return widgetId === "you" || widgetId === "nowBox";
  }
  return true;
}

function normalizeSlotOrders(
  widgets: Record<WidgetId, WidgetConfig>,
  slot: SlotId
): Record<WidgetId, WidgetConfig> {
  const inSlot = ALL_WIDGETS.filter((id) => widgets[id].slot === slot && widgets[id].visible).sort(
    (a, b) => widgets[a].order - widgets[b].order || ALL_WIDGETS.indexOf(a) - ALL_WIDGETS.indexOf(b)
  );
  if (inSlot.length === 0) return widgets;

  const next = { ...widgets };
  inSlot.forEach((id, idx) => {
    if (next[id].order !== idx) {
      next[id] = { ...next[id], order: idx };
    }
  });
  return next;
}

export function getWidgetsInSlot(state: ArrangeState, slot: SlotId): WidgetId[] {
  return ALL_WIDGETS.filter(
    (id) => state.widgets[id].visible && state.widgets[id].slot === slot
  ).sort(
    (a, b) =>
      state.widgets[a].order - state.widgets[b].order ||
      ALL_WIDGETS.indexOf(a) - ALL_WIDGETS.indexOf(b)
  );
}

export function getHiddenWidgets(state: ArrangeState): WidgetId[] {
  return ALL_WIDGETS.filter((id) => !state.widgets[id].visible);
}

export function moveWidgetToSlot(
  state: ArrangeState,
  widgetId: WidgetId,
  targetSlot: SlotId,
  targetOrder?: number
): ArrangeState {
  if (!isSlotAllowedForWidget(widgetId, targetSlot)) {
    return state;
  }

  const prevSlot = state.widgets[widgetId].slot;
  const siblings = ALL_WIDGETS.filter(
    (id) => id !== widgetId && state.widgets[id].visible && state.widgets[id].slot === targetSlot
  ).sort(
    (a, b) =>
      state.widgets[a].order - state.widgets[b].order ||
      ALL_WIDGETS.indexOf(a) - ALL_WIDGETS.indexOf(b)
  );

  const insertIndex =
    typeof targetOrder === "number" && Number.isFinite(targetOrder)
      ? Math.max(0, Math.min(siblings.length, Math.round(targetOrder)))
      : siblings.length;

  const reordered = [...siblings];
  reordered.splice(insertIndex, 0, widgetId);

  let nextWidgets: Record<WidgetId, WidgetConfig> = {
    ...state.widgets,
    [widgetId]: {
      ...state.widgets[widgetId],
      visible: true,
      slot: targetSlot,
      order: insertIndex,
    },
  };

  reordered.forEach((id, idx) => {
    nextWidgets[id] = { ...nextWidgets[id], order: idx };
  });

  if (prevSlot !== targetSlot) {
    nextWidgets = normalizeSlotOrders(nextWidgets, prevSlot);
  }

  return {
    ...state,
    widgets: nextWidgets,
  };
}

export function stepWidgetOrder(
  state: ArrangeState,
  widgetId: WidgetId,
  delta: -1 | 1
): ArrangeState {
  const cfg = state.widgets[widgetId];
  if (!cfg.visible) return state;

  const siblings = getWidgetsInSlot(state, cfg.slot);
  const currentIndex = siblings.indexOf(widgetId);
  if (currentIndex === -1) return state;

  const nextIndex = currentIndex + delta;
  if (nextIndex < 0 || nextIndex >= siblings.length) {
    return state;
  }

  const reordered = [...siblings];
  const [moved] = reordered.splice(currentIndex, 1);
  reordered.splice(nextIndex, 0, moved);

  const nextWidgets = { ...state.widgets };
  reordered.forEach((id, idx) => {
    nextWidgets[id] = { ...nextWidgets[id], order: idx };
  });

  return {
    ...state,
    widgets: nextWidgets,
  };
}

export function toggleWidgetVisible(
  state: ArrangeState,
  widgetId: WidgetId,
  force?: boolean
): ArrangeState {
  const current = state.widgets[widgetId];
  const nextVisible = typeof force === "boolean" ? force : !current.visible;
  if (nextVisible === current.visible) return state;

  let nextWidgets: Record<WidgetId, WidgetConfig> = {
    ...state.widgets,
    [widgetId]: {
      ...current,
      visible: nextVisible,
      order: nextVisible ? getWidgetsInSlot(state, current.slot).length : 0,
    },
  };
  nextWidgets = normalizeSlotOrders(nextWidgets, current.slot);

  return {
    ...state,
    widgets: nextWidgets,
  };
}

export function updateWidgetConfig(
  state: ArrangeState,
  widgetId: WidgetId,
  patch: Partial<WidgetConfig>
): ArrangeState {
  const current = state.widgets[widgetId];
  let nextState = state;

  if (patch.slot && patch.slot !== current.slot) {
    if (!isSlotAllowedForWidget(widgetId, patch.slot)) {
      return state;
    }
    nextState = moveWidgetToSlot(nextState, widgetId, patch.slot, patch.order);
  }

  const target = nextState.widgets[widgetId];
  const show: WidgetShowMode =
    patch.show === "always" || patch.show === "hover" ? patch.show : target.show;
  const size: WidgetSize =
    patch.size === "full" || patch.size === "compact" ? patch.size : target.size;
  const visible = typeof patch.visible === "boolean" ? patch.visible : target.visible;

  let nextWidgets: Record<WidgetId, WidgetConfig> = {
    ...nextState.widgets,
    [widgetId]: {
      ...target,
      visible,
      show,
      size,
      order:
        typeof patch.order === "number" && Number.isFinite(patch.order)
          ? Math.max(0, Math.round(patch.order))
          : target.order,
    },
  };
  nextWidgets = normalizeSlotOrders(nextWidgets, nextWidgets[widgetId].slot);

  return {
    ...nextState,
    widgets: nextWidgets,
  };
}

export function togglePanelsJoined(state: ArrangeState, force?: PanelMode): ArrangeState {
  const nextPanels: PanelMode =
    force === "apart" || force === "joined"
      ? force
      : state.panels === "apart"
        ? "joined"
        : "apart";
  if (nextPanels === state.panels) return state;
  return {
    ...state,
    panels: nextPanels,
  };
}

export function applyPreset(state: ArrangeState, presetId: PresetId): ArrangeState {
  const def = LAYOUT_PRESETS[presetId];
  return {
    ...state,
    mode: "rooms",
    widgets: {
      ...state.widgets,
      dock: { ...state.widgets.dock, visible: true, slot: def.dockSlot, order: 0 },
      you: { ...state.widgets.you, visible: true, slot: def.youSlot, order: 0 },
      channels: { ...state.widgets.channels, visible: def.channelsVisible, order: 0 },
      sidePanel: { ...state.widgets.sidePanel, visible: false, order: 0 },
      search: { ...state.widgets.search, visible: false, order: 0 },
      nowBox: { ...state.widgets.nowBox, visible: false, order: 0 },
    },
  };
}

export function detectActivePreset(state: ArrangeState): PresetId | null {
  if (state.mode !== "rooms") return null;
  const w = state.widgets;
  if (w.sidePanel.visible || w.search.visible || w.nowBox.visible) return null;
  if (!w.dock.visible || !w.you.visible) return null;

  for (const presetId of Object.keys(LAYOUT_PRESETS) as PresetId[]) {
    const def = LAYOUT_PRESETS[presetId];
    if (
      w.dock.slot === def.dockSlot &&
      w.you.slot === def.youSlot &&
      w.channels.visible === def.channelsVisible
    ) {
      return presetId;
    }
  }
  return null;
}

export function parseArrangeState(raw: unknown): ArrangeState {
  const fallback = createDefaultArrangeState();
  if (raw === null || raw === undefined) return fallback;

  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return fallback;
  }

  const obj = data as Record<string, unknown>;
  const mode: LayoutMode =
    obj.mode === "rooms" || obj.mode === "classic" ? obj.mode : fallback.mode;
  const panels: PanelMode =
    obj.panels === "apart" || obj.panels === "joined" ? obj.panels : fallback.panels;
  const channelsWidth = clampChannelsWidth(
    typeof obj.channelsWidth === "number" ? obj.channelsWidth : fallback.channelsWidth
  );

  const rawWidgets =
    typeof obj.widgets === "object" && obj.widgets !== null && !Array.isArray(obj.widgets)
      ? (obj.widgets as Record<string, unknown>)
      : {};

  const widgets = { ...fallback.widgets };
  for (const id of ALL_WIDGETS) {
    const candidate = rawWidgets[id];
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      continue;
    }
    const c = candidate as Record<string, unknown>;
    const def = fallback.widgets[id];
    const slotCandidate = typeof c.slot === "string" ? (c.slot as SlotId) : def.slot;
    const slot = isSlotAllowedForWidget(id, slotCandidate) ? slotCandidate : def.slot;
    const visible = typeof c.visible === "boolean" ? c.visible : def.visible;
    const order =
      typeof c.order === "number" && Number.isFinite(c.order) && c.order >= 0
        ? Math.round(c.order)
        : def.order;
    const show: WidgetShowMode =
      c.show === "always" || c.show === "hover" ? c.show : def.show;
    const size: WidgetSize =
      c.size === "full" || c.size === "compact" ? c.size : def.size;

    widgets[id] = { visible, slot, order, show, size };
  }

  let normalized = widgets;
  for (const slot of ALL_SLOTS) {
    normalized = normalizeSlotOrders(normalized, slot);
  }

  return {
    mode,
    panels,
    channelsWidth,
    widgets: normalized,
  };
}
