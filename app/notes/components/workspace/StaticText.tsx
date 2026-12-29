"use client";
// A text box's typed text for every page that is not being typed on, drawn from its blocknote/0.56.0 fragment as plain HTML, as
// Sylf Native's StaticText does. Only the page being typed on runs BlockNote, so a long note costs what one editor costs. It reads
// the fragment (lib/notes/reader `readBlocks`) and never writes it, and its type follows BlockNote's so a page does not jump when
// its editor takes over.
import { memo, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type * as Y from "yjs";
import { readBlocks, type TextBlock, type TextRun } from "@/lib/notes/reader";
import type { NotesLibrary } from "@/lib/notes/library";
import PageImage from "../PageImage";
import s from "./Workspace.module.css";

const HIGHLIGHT_LIGHT: Record<string, string> = { yellow: "#fbf3db", red: "#fbe4e4", green: "#ddedea", blue: "#ddebf1", purple: "#eae4f2", pink: "#f4dfeb", orange: "#f6e9d9", gray: "#ebeced", brown: "#e9e5e3" };
const HIGHLIGHT_DARK: Record<string, string> = { yellow: "rgba(250, 204, 21, 0.22)", red: "rgba(248, 113, 113, 0.24)", green: "rgba(52, 211, 153, 0.22)", blue: "rgba(96, 165, 250, 0.24)", purple: "rgba(192, 132, 252, 0.24)", pink: "rgba(244, 114, 182, 0.24)", orange: "rgba(251, 146, 60, 0.24)", gray: "rgba(148, 163, 184, 0.22)", brown: "rgba(180, 138, 108, 0.24)" };
const TEXT_LIGHT: Record<string, string> = { gray: "#64748b", brown: "#7c4a2d", red: "#b42318", orange: "#b54708", yellow: "#854d0e", green: "#166534", blue: "#1d4ed8", purple: "#6d28d9", pink: "#be185d" };
const TEXT_DARK: Record<string, string> = { gray: "#94a3b8", brown: "#d6a485", red: "#fca5a5", orange: "#fdba74", yellow: "#fde047", green: "#86efac", blue: "#93c5fd", purple: "#d8b4fe", pink: "#f9a8d4" };
const colourName = (value: unknown) => (typeof value === "object" && value ? String((value as { stringValue?: string }).stringValue ?? "") : String(value ?? ""));

function resolveTextColor(raw: string, dark: boolean) {
  if (!raw || raw === "default") return undefined;
  const map = dark ? TEXT_DARK : TEXT_LIGHT;
  return map[raw.toLowerCase()] ?? raw;
}

function Runs({ runs, dark }: { runs: TextRun[]; dark: boolean }) {
  const highlights = dark ? HIGHLIGHT_DARK : HIGHLIGHT_LIGHT;
  return <>{runs.map((run, i) => {
    const m = run.marks;
    const style: CSSProperties = {};
    if (m.bold) style.fontWeight = 700;
    if (m.italic) style.fontStyle = "italic";
    if (m.underline || m.strike) style.textDecorationLine = [m.underline ? "underline" : "", m.strike ? "line-through" : ""].join(" ").trim();
    if (m.code) style.fontFamily = "var(--aloft-font-instrument, ui-monospace, monospace)";
    if (m.backgroundColor) {
      const bg = colourName(m.backgroundColor);
      if (bg && bg !== "default") style.backgroundColor = highlights[bg.toLowerCase()] ?? highlights.yellow;
    }
    if (m.textColor) {
      const resolved = resolveTextColor(colourName(m.textColor), dark);
      if (resolved) style.color = resolved;
    }
    return Object.keys(style).length ? <span key={i} style={style}>{run.text}</span> : <span key={i}>{run.text}</span>;
  })}</>;
}

function Block({ block, index, dark, library, documentId }: { block: TextBlock; index: number; dark: boolean; library?: NotesLibrary; documentId?: string }): ReactNode {
  const text = block.runs.length ? <Runs runs={block.runs} dark={dark} /> : <br />;
  let body: ReactNode;
  if (block.type === "heading") {
    const level = Math.max(1, Math.min(3, Number(block.props.level ?? 1)));
    body = level === 1 ? <h1>{text}</h1> : level === 2 ? <h2>{text}</h2> : <h3>{text}</h3>;
  } else if (block.type === "bulletListItem") body = <p className={s.listItem} data-marker="•">{text}</p>;
  else if (block.type === "numberedListItem") body = <p className={s.listItem} data-marker={`${index}.`}>{text}</p>;
  else if (block.type === "checkListItem") body = <p className={s.listItem} data-marker={block.props.checked === true || block.props.checked === "true" ? "☑" : "☐"}>{text}</p>;
  else if (block.type === "toggleListItem") body = <p className={s.listItem} data-marker="▸">{text}</p>;
  else if (block.type === "divider") body = <hr className={s.staticDivider} />;
  else if (block.type === "codeBlock") body = <pre>{block.runs.map((run) => run.text).join("")}</pre>;
  else if (block.type === "quote") body = <blockquote>{text}</blockquote>;
  else if (block.type === "image") {
    const rawUrl = typeof block.props.url === "string" ? block.props.url : "";
    const assetId = rawUrl.startsWith("sylf-asset:") ? rawUrl.slice("sylf-asset:".length) : "";
    body = assetId && library && documentId ? (
      <figure className={s.staticMedia}>
        <PageImage library={library} documentId={documentId} assetId={assetId} />
        {typeof block.props.caption === "string" && block.props.caption ? <figcaption>{block.props.caption}</figcaption> : null}
      </figure>
    ) : <p className={s.placeholderMedia} aria-label="Picture" />;
  } else body = <p>{text}</p>;
  return (
    <div className={s.block}>
      {body}
      {block.children.length ? <div className={s.nested}><Blocks blocks={block.children} dark={dark} library={library} documentId={documentId} /></div> : null}
    </div>
  );
}

function Blocks({ blocks, dark, library, documentId }: { blocks: TextBlock[]; dark: boolean; library?: NotesLibrary; documentId?: string }) {
  // A numbered item counts on from the one before it; anything else starts the count again.
  const numbers = blocks.reduce<number[]>((list, block, i) => [...list, block.type === "numberedListItem" ? (list[i - 1] ?? 0) + 1 : 0], []);
  return <>{blocks.map((block, i) => <Block key={block.id} block={block} index={numbers[i]} dark={dark} library={library} documentId={documentId} />)}</>;
}

function StaticText({ doc, fragment = "body", dark = false, library, documentId }: { doc: Y.Doc; fragment?: string; dark?: boolean; library?: NotesLibrary; documentId?: string }) {
  const [blocks, setBlocks] = useState(() => readBlocks(doc.getXmlFragment(fragment)));
  useEffect(() => {
    const node = doc.getXmlFragment(fragment);
    const update = () => setBlocks(readBlocks(node));
    update();
    node.observeDeep(update);
    return () => node.unobserveDeep(update);
  }, [doc, fragment]);
  return <div className={s.staticText} data-notes-text><Blocks blocks={blocks} dark={dark} library={library} documentId={documentId} /></div>;
}

export default memo(StaticText);
