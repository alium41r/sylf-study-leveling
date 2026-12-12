"use client";
// A text box's typed text for every page that is not being typed on, drawn from its blocknote/0.56.0 fragment as plain HTML, as
// Sylf Native's StaticText does. Only the page being typed on runs BlockNote, so a long note costs what one editor costs. It reads
// the fragment (lib/notes/reader `readBlocks`) and never writes it, and its type follows BlockNote's so a page does not jump when
// its editor takes over.
import { memo, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type * as Y from "yjs";
import { readBlocks, type TextBlock, type TextRun } from "@/lib/notes/reader";
import s from "./Workspace.module.css";

const HIGHLIGHT: Record<string, string> = { yellow: "#fbf3db", red: "#fbe4e4", green: "#ddedea", blue: "#ddebf1", purple: "#eae4f2", pink: "#f4dfeb", orange: "#f6e9d9", gray: "#ebeced", brown: "#e9e5e3" };
const colourName = (value: unknown) => (typeof value === "object" && value ? String((value as { stringValue?: string }).stringValue ?? "") : String(value ?? ""));

function Runs({ runs }: { runs: TextRun[] }) {
  return <>{runs.map((run, i) => {
    const m = run.marks;
    const style: CSSProperties = {};
    if (m.bold) style.fontWeight = 700;
    if (m.italic) style.fontStyle = "italic";
    if (m.underline || m.strike) style.textDecorationLine = [m.underline ? "underline" : "", m.strike ? "line-through" : ""].join(" ").trim();
    if (m.code) style.fontFamily = "var(--aloft-font-instrument, ui-monospace, monospace)";
    if (m.backgroundColor) style.backgroundColor = HIGHLIGHT[colourName(m.backgroundColor)] ?? HIGHLIGHT.yellow;
    if (m.textColor && colourName(m.textColor) !== "default") style.color = colourName(m.textColor);
    return Object.keys(style).length ? <span key={i} style={style}>{run.text}</span> : <span key={i}>{run.text}</span>;
  })}</>;
}

function Block({ block, index }: { block: TextBlock; index: number }): ReactNode {
  const text = block.runs.length ? <Runs runs={block.runs} /> : <br />;
  let body: ReactNode;
  if (block.type === "heading") {
    const level = Math.max(1, Math.min(3, Number(block.props.level ?? 1)));
    body = level === 1 ? <h1>{text}</h1> : level === 2 ? <h2>{text}</h2> : <h3>{text}</h3>;
  } else if (block.type === "bulletListItem") body = <p className={s.listItem} data-marker="•">{text}</p>;
  else if (block.type === "numberedListItem") body = <p className={s.listItem} data-marker={`${index}.`}>{text}</p>;
  else if (block.type === "checkListItem") body = <p className={s.listItem} data-marker={block.props.checked === true || block.props.checked === "true" ? "☑" : "☐"}>{text}</p>;
  else if (block.type === "codeBlock") body = <pre>{block.runs.map((run) => run.text).join("")}</pre>;
  else if (block.type === "quote") body = <blockquote>{text}</blockquote>;
  else if (block.type === "image") body = <p className={s.placeholderMedia} aria-label="Picture" />;
  else body = <p>{text}</p>;
  return (
    <div className={s.block}>
      {body}
      {block.children.length ? <div className={s.nested}><Blocks blocks={block.children} /></div> : null}
    </div>
  );
}

function Blocks({ blocks }: { blocks: TextBlock[] }) {
  // A numbered item counts on from the one before it; anything else starts the count again.
  const numbers = blocks.reduce<number[]>((list, block, i) => [...list, block.type === "numberedListItem" ? (list[i - 1] ?? 0) + 1 : 0], []);
  return <>{blocks.map((block, i) => <Block key={block.id} block={block} index={numbers[i]} />)}</>;
}

function StaticText({ doc, fragment = "body" }: { doc: Y.Doc; fragment?: string }) {
  const [blocks, setBlocks] = useState(() => readBlocks(doc.getXmlFragment(fragment)));
  useEffect(() => {
    const node = doc.getXmlFragment(fragment);
    const update = () => setBlocks(readBlocks(node));
    update();
    node.observeDeep(update);
    return () => node.unobserveDeep(update);
  }, [doc, fragment]);
  return <div className={s.staticText} data-notes-text><Blocks blocks={blocks} /></div>;
}

export default memo(StaticText);
