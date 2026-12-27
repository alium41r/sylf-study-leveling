export const MAX_EXTRACTED_CHARS = 60_000;

export type ImportErrorCode =
  | "IMPORT_TOO_LARGE"
  | "IMPORT_UNSUPPORTED"
  | "IMPORT_NO_TEXT"
  | "IMPORT_FAILED";

export interface ExtractionResult {
  text: string;
  pages: { from: number; to: number }[];
  partial: boolean;
  partialReason: string | null;
  method: "TEXT" | "VISION" | "PASTE";
}
