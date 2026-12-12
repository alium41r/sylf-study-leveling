// A page's typed text as plain blocks, read from its blocknote/0.56.0 Yjs fragment for every page that is not being typed on. It
// reads the fragment and never writes it: only BlockNote writes BlockNote. Shared by the web's Notes and Sylf Native (through
// @sylf/shared, which re-exports it in rich-text/StaticText); moved here from Native's StaticText. Pure: no DOM or React.
import * as Y from "yjs";

export type TextMark = Record<string, unknown>;
export interface TextRun { text: string; marks: TextMark }
export interface TextBlock { id: string; type: string; props: Record<string, unknown>; runs: TextRun[]; children: TextBlock[] }

function runsOf(element: Y.XmlElement): TextRun[] {
  const runs: TextRun[] = [];
  for (const child of element.toArray()) {
    if (child instanceof Y.XmlText) {
      for (const op of child.toDelta() as { insert: unknown; attributes?: TextMark }[]) if (typeof op.insert === "string") runs.push({ text: op.insert, marks: op.attributes ?? {} });
    } else if (child instanceof Y.XmlElement) runs.push(...runsOf(child));
  }
  return runs;
}

/** blockGroup > blockContainer > (content element, blockGroup?) */
export function readBlocks(fragment: Y.XmlFragment | Y.XmlElement): TextBlock[] {
  const blocks: TextBlock[] = [];
  for (const node of fragment.toArray()) {
    if (!(node instanceof Y.XmlElement)) continue;
    if (node.nodeName === "blockGroup") { blocks.push(...readBlocks(node)); continue; }
    if (node.nodeName !== "blockContainer") continue;
    const [content, group] = node.toArray().filter((n): n is Y.XmlElement => n instanceof Y.XmlElement);
    if (!content) continue;
    blocks.push({ id: String(node.getAttribute("id") ?? blocks.length), type: content.nodeName, props: content.getAttributes() as Record<string, unknown>, runs: runsOf(content), children: group ? readBlocks(group) : [] });
  }
  return blocks;
}

/** Whether a fragment (the page's body unless named) has any typed text or picture in it. */
export function hasText(doc: Y.Doc, fragment = "body") {
  const walk = (blocks: TextBlock[]): boolean => blocks.some((b) => b.runs.some((r) => r.text.trim()) || b.type === "image" || walk(b.children));
  return walk(readBlocks(doc.getXmlFragment(fragment)));
}
