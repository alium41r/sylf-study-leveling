// Draws a crop plan (lib/resources/question-crop.ts) from an open pdf.js document into one small JPEG for Sylvie. Browser only.
import { ATTACH_JPEG_QUALITY, type CropPlan } from "./question-crop";

export interface RectRenderer {
  renderRect(index: number, rect: { x: number; y: number; width: number; height: number }, scale: number): Promise<HTMLCanvasElement>;
}

export async function renderCropImage(source: RectRenderer, plan: CropPlan, name: string): Promise<File> {
  const out = document.createElement("canvas");
  out.width = plan.width;
  out.height = plan.height;
  const context = out.getContext("2d");
  if (!context) throw new Error("This browser cannot draw the picture.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, out.width, out.height);
  for (const slice of plan.slices) {
    const piece = await source.renderRect(slice.page - 1, slice, plan.scale);
    context.drawImage(piece, slice.dx, slice.dy, slice.dw, slice.dh);
    piece.width = 0; // free the pixels now
  }
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/jpeg", ATTACH_JPEG_QUALITY));
  out.width = 0;
  if (!blob) throw new Error("The picture could not be made.");
  return new File([blob], name, { type: "image/jpeg" });
}
