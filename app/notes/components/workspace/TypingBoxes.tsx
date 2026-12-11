"use client";
// The boxes of the page being typed on, each with its editor: the body and any text boxes run BlockNote (NotesEditor, embedded on
// the page's own text stream), pictures show as they are. Boxes move and resize with their handles (PageContentBox). Only one page
// runs these at a time; every other page draws its text statically (StaticText).
import { lazy, Suspense } from "react";
import type { NotesLibrary, NoteSummary } from "@/lib/notes/library";
import type { TextBox } from "@/lib/notes/text-boxes";
import type { DocumentDescriptor } from "@/lib/notes/contracts";
import type { OpenPage } from "./page-sources";
import PageContentBox from "../PageContentBox";
import PageImage from "../PageImage";
import StaticText from "./StaticText";

const NotesEditor = lazy(() => import("../NotesEditor"));
type Page = DocumentDescriptor["pages"][number];
const quiet = () => undefined;

export default function TypingBoxes({ library, note, page, boxes, open, scale, selected, onSelect, toolbar, onBack, onError, registerLeave }: {
  library: NotesLibrary;
  note: NoteSummary;
  page: Page;
  boxes: TextBox[];
  open: OpenPage;
  scale: number;
  selected: string;
  onSelect(id: string): void;
  toolbar: HTMLElement | null;
  onBack(): void;
  onError(message: string): void;
  registerLeave(leave?: () => Promise<void>): () => void;
}) {
  const text = open.text;
  if (!text) return null;
  const shown = boxes.filter((box) => !box.removed).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return (
    <>
      {shown.map((box) => (
        <PageContentBox
          key={box.id}
          box={box}
          selected={selected === box.id}
          enabled
          zoom={() => scale}
          pageWidth={page.width}
          peers={shown}
          guides={quiet}
          onSelect={() => onSelect(box.id)}
          onChange={(next) => { try { text.boxes.set(next); } catch (error) { onError((error as Error).message); } }}
        >
          {box.kind === "image" && box.assetId ? (
            <PageImage library={library} documentId={note.id} assetId={box.assetId} />
          ) : (
            // Until the editor has loaded, the text it will edit shows as it is, so nothing moves when it arrives.
            <Suspense fallback={<StaticText doc={text.stream.doc} fragment={box.id} />}>
              <NotesEditor
                library={library}
                note={note}
                pageId={page.pageId}
                fragment={box.id}
                onBack={onBack}
                onError={onError}
                onState={quiet}
                registerLeave={registerLeave}
                embedded={{ header: null, toolbar: selected === box.id ? toolbar : null, enabled: true, stream: text.stream, focusOnOpen: selected === box.id && box.id !== "body" }}
              />
            </Suspense>
          )}
        </PageContentBox>
      ))}
    </>
  );
}
