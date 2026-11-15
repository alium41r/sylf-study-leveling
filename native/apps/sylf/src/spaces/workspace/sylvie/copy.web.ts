// Copying a card's Markdown in the web build and the desktop app. The page's own clipboard is tried first. The desktop app grants no web
// permission, the clipboard included (`apps/desktop/src/main.mjs`), so there it is refused and Copy said "Couldn't copy that" (found in the
// Stage 6 live run). The copy command needs no permission: it copies what is selected, on the student's own press, so the words are put in
// a field off screen, selected and copied, and whatever had the keyboard gets it back.
export const canCopy = typeof document !== "undefined";

function copyBySelection(text: string): boolean {
  const before = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.setAttribute("aria-hidden", "true");
  field.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none";
  document.body.appendChild(field);
  try {
    field.select();
    field.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    before?.focus?.({ preventScroll: true });
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* refused: the desktop app grants no clipboard permission */ }
  return copyBySelection(text);
}
