// A reply's Markdown, split into what the website draws itself and what its Markdown renderer draws. Sylvie writes ordinary Markdown with a
// few richer pieces in it (the same format Sylf Native reads, `native/apps/sylf/src/shell/rich-text/parse.ts`):
//
// - fenced ```svg, ```chart, ```flashcards, ```quiz, ```steps and ```plot payloads, each checked by `parsePayload` before anything draws it;
//   one it refuses stays in the Markdown as code, exactly as she wrote it;
// - callouts (`> [!tip] Title`, `> [!warning]`, `> [!note]` and their synonyms), whose bodies are read the same way, two levels deep.
//
// Everything else (paragraphs, lists, tables, `- [ ]` checklists, maths, code) stays Markdown for the shared renderer, which already draws
// GitHub Markdown and KaTeX safely. Pure and never throws, so it runs on every streamed delta and is tested without a browser.
import { isPayloadKind, parsePayload, type Payload, type PayloadKind } from "./payloads";

export type CalloutTone = "tip" | "warning" | "note";
export type RichSegment =
  | { kind: "markdown"; text: string }
  | { kind: "payload"; payload: Payload }
  /** A payload fence still being written: shown as a quiet placeholder rather than half a drawing or half the JSON. */
  | { kind: "pending"; payload: PayloadKind }
  | { kind: "callout"; tone: CalloutTone; title: string; segments: RichSegment[] };

const PAYLOAD_FENCE = /^\s{0,3}```\s*([A-Za-z]+)\s*$/;
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})/;
const CALLOUT = /^\s{0,3}>\s?\[!([A-Za-z]{1,16})\]\s*(.*)$/;
const QUOTED = /^\s{0,3}>/;
const CALLOUT_TONES: Record<string, CalloutTone> = { tip: "tip", hint: "tip", success: "tip", warning: "warning", caution: "warning", danger: "warning", important: "warning" };
/** Callouts inside callouts are read this deep; below it, `[!tip]` is an ordinary quote. */
const CALLOUT_DEPTH = 2;

/** Splits Markdown into segments. `live` means the text is still arriving: an unclosed payload fence then waits as `pending`. */
export function splitRichBlocks(source: string, { live = false }: { live?: boolean } = {}, depth = 0): RichSegment[] {
  const lines = (typeof source === "string" ? source : "").replace(/\r\n/g, "\n").split("\n");
  const segments: RichSegment[] = [];
  let markdown: string[] = [];
  const flush = () => {
    const text = markdown.join("\n").replace(/^\n+|\s+$/g, "");
    if (text.trim()) segments.push({ kind: "markdown", text });
    markdown = [];
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const payloadFence = PAYLOAD_FENCE.exec(line);
    const language = payloadFence?.[1]?.toLowerCase() ?? "";
    if (payloadFence && isPayloadKind(language)) {
      const body: string[] = [];
      let at = index + 1;
      for (; at < lines.length && !/^\s{0,3}```\s*$/.test(lines[at]!); at++) body.push(lines[at]!);
      const closed = at < lines.length;
      if (!closed && live) { flush(); segments.push({ kind: "pending", payload: language }); index = lines.length; continue; }
      const payload = parsePayload(language, body.join("\n"));
      if (payload) { flush(); segments.push({ kind: "payload", payload }); index = at; continue; }
      // Refused: kept as she wrote it, so the Markdown renderer shows it as code.
      markdown.push(line, ...body, ...(closed ? [lines[at]!] : ["```"]));
      index = at;
      continue;
    }
    const fence = FENCE_OPEN.exec(line);
    if (fence) {
      // Any other fence is code: copied through untouched, so nothing inside it is read as a callout or a payload.
      const marker = fence[1]!;
      markdown.push(line);
      for (index++; index < lines.length; index++) {
        markdown.push(lines[index]!);
        const trimmed = lines[index]!.trim();
        if (trimmed.startsWith(marker[0]!.repeat(marker.length)) && trimmed.replace(new RegExp(`\\${marker[0]}`, "g"), "") === "") break;
      }
      continue;
    }
    const callout = depth < CALLOUT_DEPTH ? CALLOUT.exec(line) : null;
    if (callout) {
      flush();
      const body: string[] = [];
      for (index++; index < lines.length && QUOTED.test(lines[index]!); index++) body.push(lines[index]!.replace(/^\s{0,3}>\s?/, ""));
      index--;
      segments.push({
        kind: "callout",
        tone: CALLOUT_TONES[callout[1]!.toLowerCase()] ?? "note",
        title: callout[2]!.trim().slice(0, 120),
        segments: splitRichBlocks(body.join("\n"), { live }, depth + 1),
      });
      continue;
    }
    markdown.push(line);
  }
  flush();
  return segments;
}

/** Whether any segment needs the website's own drawing, so a plain reply can go straight to the Markdown renderer. */
export const hasRichSegments = (segments: readonly RichSegment[]): boolean => segments.some((segment) => segment.kind !== "markdown");
