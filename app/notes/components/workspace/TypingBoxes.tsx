"use client";
// The boxes of the page being typed on, each with its editor: the body and any text boxes run BlockNote (NotesEditor, embedded on
// the page's own text stream), pictures show as they are. Boxes move and resize with their handles (PageContentBox). Only one page
// runs these at a time; every other page draws its text statically (StaticText).
import { lazy, Suspense, useState } from "react";
import type { NotesLibrary, NoteSummary } from "@/lib/notes/library";
import type { TextBox } from "@/lib/notes/text-boxes";
import type { DocumentDescriptor } from "@/lib/notes/contracts";
import type { OpenPage } from "./page-sources";
import PageContentBox from "../PageContentBox";
import PageImage from "../PageImage";
import StaticText from "./StaticText";
import s from "./Workspace.module.css";

const NotesEditor = lazy(() => import("../NotesEditor"));
type Page = DocumentDescriptor["pages"][number];
const quiet = () => undefined;

export default function TypingBoxes({ library, note, page, boxes, open, scale, continuous, dark, selected, onSelect, onGrow, toolbar, onBack, onError, registerLeave }: {
  library: NotesLibrary;
  note: NoteSummary;
  page: Page;
  boxes: TextBox[];
  open: OpenPage;
  scale: number;
  continuous?: boolean;
  dark?: boolean;
  selected: string;
  onSelect(id: string): void;
  onGrow?(pageId: string, bottom: number): void;
  toolbar: HTMLElement | null;
  onBack(): void;
  onError(message: string): void;
  registerLeave(leave?: () => Promise<void>): () => void;
}) {
  const [snapGuides, setSnapGuides] = useState<{ axis: "x" | "y"; value: number }[]>([]);
  const text = open.text;
  if (!text) return null;
  const shown = boxes.filter((box) => !box.removed).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const activeId = shown.some((b) => b.id === selected) ? selected : (shown[0]?.id ?? "body");
  return (
    <>
      {snapGuides.map((guide, i) => (
        <span
          key={`${guide.axis}:${guide.value}:${i}`}
          className={s.snapGuide}
          data-axis={guide.axis}
          style={guide.axis === "x" ? { left: guide.value } : { top: guide.value }}
          aria-hidden
        />
      ))}
      {shown.map((box) => (
        <PageContentBox
          key={box.id}
          box={box}
          selected={activeId === box.id}
          enabled
          zoom={() => scale}
          pageWidth={page.width}
          pageHeight={continuous ? undefined : page.height}
          peers={shown}
          guides={setSnapGuides}
          onSelect={() => onSelect(box.id)}
          onMeasure={(height) => {
            try { text.boxes.measure(box.id, height); } catch { /* Best-effort geometry update. */ }
            onGrow?.(page.pageId, box.y + height);
          }}
          onChange={(next) => {
            try {
              text.boxes.set(next);
              if (next.removed) onSelect("body");
              else if (continuous) onGrow?.(page.pageId, next.y + next.height);
            } catch (error) {
              onError((error as Error).message);
              throw error;
            }
          }}
        >
          {box.kind === "image" && box.assetId ? (
            <PageImage library={library} documentId={note.id} assetId={box.assetId} />
          ) : (
            // Until the editor has loaded, the text it will edit shows as it is, so nothing moves when it arrives.
            <Suspense fallback={<StaticText doc={text.stream.doc} fragment={box.id} dark={dark} library={library} documentId={note.id} />}>
              <NotesEditor
                library={library}
                note={note}
                pageId={page.pageId}
                fragment={box.id}
                onBack={onBack}
                onError={onError}
                onState={quiet}
                registerLeave={registerLeave}
                embedded={{ header: null, toolbar: activeId === box.id ? toolbar : null, enabled: true, stream: text.stream, focusOnOpen: activeId === box.id && box.id !== "body" }}
              />
            </Suspense>
          )}
        </PageContentBox>
      ))}
    </>
  );
}
