// Copying a card's Markdown: the page's clipboard first, then the selection command (works where the clipboard permission is refused).
function copyBySelection(text: string): boolean {
  if (typeof document === "undefined") return false;
  const before = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.setAttribute("aria-hidden", "true");
  field.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none";
  document.body.appendChild(field);
  try { field.select(); field.setSelectionRange(0, text.length); return document.execCommand("copy"); } catch { return false; } finally { field.remove(); before?.focus?.({ preventScroll: true }); }
}
export async function copyText(text: string): Promise<boolean> {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* refused */ }
  return copyBySelection(text);
}
