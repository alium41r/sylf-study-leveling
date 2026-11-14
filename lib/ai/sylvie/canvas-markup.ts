// Sylvie's canvas markup, read as plain Markdown where cards are not drawn. Sylf Native lets her write `:::card id=… title="…"` …
// `:::` directives, which its canvas lays out as cards; the website does not draw them (the owner chose Native only), so a message
// written there would otherwise show raw directive lines. This keeps every word: a card's opening line becomes its title in bold, its
// closing line goes, and fenced `sylf-…` blocks (data for the canvas, never prose) are left out. Code fences keep their contents as
// written, and anything else, including drawing, chart, flashcard and quiz fences, stays exactly as it was, so it shows as code.
// The stored message is never changed: this is display only.

const OPEN = /^\s{0,3}:::\s*card\b(.*)$/i;
const CLOSE = /^\s{0,3}:::\s*$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)/;
const TITLE = /\btitle\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/i;

export function plainCanvasMarkup(content: string): string {
  if (typeof content !== "string" || (!content.includes(":::") && !content.includes("sylf-"))) return content;
  const out: string[] = [];
  let fence: { marker: string; hidden: boolean } | null = null;
  let cardDepth = 0;
  for (const line of content.replace(/\r\n/g, "\n").split("\n")) {
    if (fence) {
      if (line.trim().startsWith(fence.marker) && line.trim().replace(/[`~]/g, "") === "") { if (!fence.hidden) out.push(line); fence = null; }
      else if (!fence.hidden) out.push(line);
      continue;
    }
    const opening = FENCE.exec(line);
    if (opening) {
      fence = { marker: opening[1]!, hidden: opening[2]!.toLowerCase().startsWith("sylf-") };
      if (!fence.hidden) out.push(line);
      continue;
    }
    const card = OPEN.exec(line);
    if (card) {
      cardDepth++;
      const title = TITLE.exec(card[1] ?? "");
      const words = (title?.[1] ?? title?.[2] ?? title?.[3] ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (words) out.push(`**${words.replace(/\*/g, "\\*")}**`, "");
      continue;
    }
    if (cardDepth > 0 && CLOSE.test(line)) { cardDepth--; continue; }
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
