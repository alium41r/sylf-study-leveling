// Which glyph stands for which tool (mirrors native/apps/sylf/src/spaces/workspace/icons.ts).
import type { ToolId } from "@/lib/workspace/tools";
import type { GlyphName } from "./glyphs";

export const TOOL_ICONS: Record<ToolId, GlyphName> = { notes: "notes", pdfs: "pdf", whiteboard: "whiteboard", sylvie: "sylvie", timer: "timer", calculator: "calculator", audio: "audio", resources: "resources" };
