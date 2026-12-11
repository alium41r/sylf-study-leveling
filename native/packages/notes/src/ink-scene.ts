// One page of ink, as every Native renderer sees it. The scene lives in the web repository's lib/notes/reader, shared with the
// web's Resources reader, and is re-exported here so Native's imports stay as they were.
export { InkScene, inkThumbnail, boundsOf, unionOf, shapeSamples, liveOutline, brushFor } from "@sylf/shared";
export type { InkTool, ShapeKind, Rect, RenderStroke, Point, InkSceneOptions, LineStyle, PenOptions } from "@sylf/shared";
