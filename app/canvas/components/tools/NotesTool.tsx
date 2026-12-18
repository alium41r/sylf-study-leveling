"use client";
import DocumentTool from "./notes/DocumentTool";
import type { ToolProps } from "./contract";

export default function NotesTool(props: ToolProps) {
  return <DocumentTool {...props} mode="note" />;
}
