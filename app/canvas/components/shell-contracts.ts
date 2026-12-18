// Orchestrator-owned contracts between the canvas shell's parts, so each part can be built on its own and composed by
// CanvasScreen. They mirror native's props (native/apps/sylf/src/spaces/workspace/*). Do not change a signature without
// telling every owner: canvas/ (camera + input + dots), window/ (frames + tool host), dock/ (Command Center), CanvasScreen.
import type { ReactNode, RefObject } from "react";
import type { Camera, Rect, Size } from "@/lib/workspace/canvas";
import type { ToolLifecycle } from "@/lib/workspace/lifecycle";
import type { ToolId } from "@/lib/workspace/tools";
import type { DockPlace, WorkspaceState, WorkspaceWindow } from "@/lib/workspace/windows";
import type { WorkspaceModel } from "@/lib/workspace/model";

/**
 * The camera while it moves: web's stand-in for native's shared values. Reading and writing it never renders React.
 * Subscribers run at most once per animation frame, with the latest camera. Parts that follow the camera (the world layer,
 * the dot grid, overview switches) subscribe and write styles straight to the DOM.
 */
export interface LiveCamera {
  get(): Camera;
  set(camera: Camera): void;
  subscribe(listener: (camera: Camera) => void): () => void;
  /** The canvas's size in CSS pixels, kept current by WorkspaceCanvas. */
  viewport(): Size;
}

/** canvas/useCamera.ts → `useCamera(model, resting, viewport)` */
export interface CameraControls {
  camera: LiveCamera;
  /** Writes the camera to the model (persisted); call when a gesture comes to rest. */
  commit(camera: Camera): void;
  /** Stops any momentum or animation in flight. */
  stop(): void;
}

/** canvas/WorkspaceCanvas.tsx */
export interface WorkspaceCanvasProps {
  camera: LiveCamera;
  viewport: Size | null;
  /** Rects (world coordinates) of tools that own two-finger pinch (`pinchRegions(state)`); a pinch there is the tool's. */
  regions: readonly Rect[];
  /** Windows are laid out in screen space (compact / fill / preset): no pan, no zoom, no dots motion. */
  stacked: boolean;
  /** Space held / hand mode: any drag pans, even over windows. */
  hand: boolean;
  commit(camera: Camera): void;
  stop(): void;
  onViewport(size: Size): void;
  /** The person moved the camera themselves (pan/zoom), as opposed to the model framing something. */
  onUserMove(): void;
  /** Screen-space chrome above the world (dock, empty state, notices). */
  overlay?: ReactNode;
  /** Windows, in world coordinates; rendered inside the transformed world layer (or untransformed when stacked). */
  children?: ReactNode;
}

/** window/WorkspaceWindow.tsx → `WindowView` */
export interface WindowViewProps {
  window: WorkspaceWindow;
  title: string;
  focused: boolean;
  lifecycle: ToolLifecycle;
  /** Opened since the page mounted: plays the arrival animation. */
  fresh: boolean;
  /** Most-recently-used rank; tools mount staggered by 48 ms × this. */
  fillOrder: number;
  /** Below OVERVIEW_ZOOM: the window is its name in large type; pressing it frames it. */
  overview: boolean;
  /** Screen-space rect when laid out (compact / fill / preset), else null (free, world coordinates). */
  stacked: Rect | null;
  bottomInset: number;
  tiled: boolean;
  preset: boolean;
  single: boolean;
  camera: LiveCamera;
}

/** dock/DockShelf.tsx */
export interface DockShelfProps {
  state: WorkspaceState;
  model: WorkspaceModel;
  tuckable: boolean;
  place: DockPlace;
  top: number;
  bottom: number;
  safeBottom: number;
  edges: { left: number; right: number };
  sides: { left: number; right: number };
  askBeside: boolean;
  ask: ReactNode;
  tools: ReactNode;
}

/** Dragging a tool out of the Command Center onto the canvas. Owned by CanvasScreen, used by dock/CommandCenter. */
export interface ToolDrag {
  start(tool: ToolId, pointer: { clientX: number; clientY: number }): void;
  move(pointer: { clientX: number; clientY: number }): void;
  end(tool: ToolId, clientX: number, clientY: number, cancelled: boolean): void;
}

/** dock/CommandCenter.tsx */
export interface CommandCenterProps {
  state: WorkspaceState;
  height: number;
  place: DockPlace;
  /** Room along the dock's axis, in px; undefined until measured. */
  room?: number;
  magnify: boolean;
  drag?: ToolDrag;
  /** The canvas's own compact decision (stage width < 600), so the dock never re-measures the browser window. */
  compact?: boolean;
}

/** A layout the page passes down for the root element, so parts can measure against it. */
export type RootRef = RefObject<HTMLDivElement | null>;
