// Copying a card's Markdown in the web build and the desktop app, through the page's own clipboard.
export const canCopy = typeof navigator !== "undefined" && !!navigator.clipboard?.writeText;
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
