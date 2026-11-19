import type { StoredBackdropFile } from "./background-file";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function pickLocalBackdropFile(): Promise<StoredBackdropFile | null> {
  if (typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp";
    let settled = false;
    const finish = (value: StoredBackdropFile | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file || file.size > MAX_BYTES || (file.type && !ALLOWED_TYPES.has(file.type))) {
        finish(null);
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => finish(null);
      reader.onload = () => {
        if (typeof reader.result !== "string") {
          finish(null);
          return;
        }
        const uri = reader.result;
        const img = new Image();
        img.onload = () => finish({ uri, name: file.name, width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => finish({ uri, name: file.name });
        img.src = uri;
      };
      reader.readAsDataURL(file);
    };
    window.addEventListener("focus", () => setTimeout(() => { if (!input.files?.length) finish(null); }, 400), { once: true });
    input.click();
  });
}

export function clearLocalBackdropFile(): void {
  // Data URLs live in Focus preferences; nothing external to revoke.
}
