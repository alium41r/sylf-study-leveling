import { Suspense } from "react";
import type { Metadata } from "next";
import CanvasScreen from "./components/CanvasScreen";
import CanvasSkeleton from "./components/CanvasSkeleton";

export const metadata: Metadata = { title: "Canvas", robots: { index: false } };

export default function CanvasPage() {
  return (
    <Suspense fallback={<CanvasSkeleton />}>
      <CanvasScreen />
    </Suspense>
  );
}
