import type { FocusTimerPosition } from "@/lib/focus-background-types";

export interface BackgroundItem {
  id: number;
  categoryId: number;
  name: string;
  storagePath: string;
  width: number;
  height: number;
  aspectRatio: number;
  focalX: number;
  focalY: number;
  timerPosition: FocusTimerPosition;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  publicUrl: string;
}

export interface CategoryItem {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  backgroundsCount: number;
  backgrounds: BackgroundItem[];
}

export interface ImageTelemetry {
  width: number;
  height: number;
  aspectRatio: number;
  isRecommended16x9: boolean;
  isValidResolution: boolean;
  sizeBytes: number;
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Telemetry extractor for local image files with leak-proof cleanup. */
export function analyzeImageFile(file: File): Promise<ImageTelemetry> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();

    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(url);
    };

    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      cleanup();

      const aspectRatio = Number((width / height).toFixed(4));
      const isRecommended16x9 = aspectRatio >= 1.65 && aspectRatio <= 1.85;
      const isValidResolution = width >= 1280 && height >= 720;
      resolve({ width, height, aspectRatio, isRecommended16x9, isValidResolution, sizeBytes: file.size });
    };

    img.onerror = () => {
      cleanup();
      reject(new Error("Unable to decode image file."));
    };

    img.src = url;
  });
}
