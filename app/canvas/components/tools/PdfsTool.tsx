"use client";
import DocumentTool from "./notes/DocumentTool";
import type { ToolProps } from "./contract";

export default function PdfsTool(props: ToolProps) {
  return <DocumentTool {...props} mode="pdf" />;
}
