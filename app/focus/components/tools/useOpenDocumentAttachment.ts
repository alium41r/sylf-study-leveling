"use client";
// Shows Sylvie the question a student asks about, from the paper or worksheet open in the Resources tool. While the draft names a
// question ("help with question 2", "3(b)", "this page") and a document is open, one small JPEG of just that question is put in the
// composer's own image tray, where the student sees it and can remove it before sending. It is the ordinary attachment, so it goes
// out and is counted like any picture the student adds. Nothing is attached to a message that names no question.
import { useEffect, useRef } from "react";
import { apiFetch } from "@/lib/api-transport";
import type { ComposerImage } from "@/lib/ai/sylvie/image-contract";
import { parseQuestionReference, referenceLabel, referenceShortName } from "@/lib/resources/question-reference";
import { planCrop, wholePage, worksheetQuestionPages, type PageRegion } from "@/lib/resources/question-crop";
import { renderCropImage } from "@/lib/resources/question-image";
import { useFocusTools, type FocusOpenDocument } from "../FocusToolsContext";

const DEBOUNCE_MS = 400;

interface Attached { key: string; file: File; seen: boolean }

/** The regions to show for a reference: the bank's for a question paper, the index's pages for a worksheet, else the page in view. */
async function regionsFor(doc: FocusOpenDocument, label: string | null, number: number | null, page: number, signal: AbortSignal): Promise<PageRegion[]> {
  const sizes = await doc.source.pages();
  const size = (n: number) => sizes[n - 1];
  const inView = () => [wholePage(Math.min(Math.max(page, 1), sizes.length), size(Math.min(Math.max(page, 1), sizes.length)))];
  if (number === null || label === null) return inView();
  if (doc.kind === "worksheet") {
    const pages = worksheetQuestionPages(doc.index ?? [], number, sizes.length);
    return pages ? pages.map((n) => wholePage(n, size(n))) : inView();
  }
  try {
    const response = await apiFetch(`/api/resources/documents/${encodeURIComponent(doc.id)}/questions?label=${encodeURIComponent(label)}`, { cache: "no-store", signal });
    const body = (await response.json().catch(() => ({}))) as { regions?: PageRegion[] };
    return response.ok && body.regions?.length ? body.regions : inView();
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    return inView();
  }
}

export function useOpenDocumentAttachment({ draft, images, addFiles, remove }: {
  draft: string;
  images: readonly ComposerImage[];
  addFiles: (files: File[]) => void;
  remove: (id: string) => void;
}) {
  const { openDocument, openDocumentPage } = useFocusTools();
  const attached = useRef<Attached | null>(null);
  const dismissed = useRef<string | null>(null);
  const latest = useRef({ images, addFiles, remove });
  useEffect(() => { latest.current = { images, addFiles, remove }; });

  // The student took the picture out: do not put it back for the same question.
  useEffect(() => {
    const held = attached.current;
    if (!held) return;
    if (images.some((image) => image.file === held.file)) held.seen = true;
    else if (held.seen) { dismissed.current = held.key; attached.current = null; }
  }, [images]);

  useEffect(() => {
    const drop = () => {
      const held = attached.current;
      if (!held) return;
      attached.current = null;
      const image = latest.current.images.find((item) => item.file === held.file);
      if (image) latest.current.remove(image.id);
    };
    const reference = openDocument ? parseQuestionReference(draft) : null;
    if (!openDocument || !reference) { drop(); dismissed.current = null; return; }
    const label = referenceLabel(reference);
    const key = `${openDocument.id}:${label ?? `page${openDocumentPage}`}`;
    if (attached.current?.key === key || dismissed.current === key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        const regions = await regionsFor(openDocument, label, reference.number, openDocumentPage, controller.signal);
        const sizes = await openDocument.source.pages();
        const plan = planCrop(regions, (n) => sizes[n - 1]);
        if (!plan || controller.signal.aborted) return;
        const name = `${referenceShortName(reference)} · ${openDocument.title}.jpg`.replace(/[\\/]/g, "-");
        const file = await renderCropImage(openDocument.source, plan, name);
        if (controller.signal.aborted) return;
        drop();
        attached.current = { key, file, seen: false };
        latest.current.addFiles([file]);
      })().catch(() => undefined);
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [draft, openDocument, openDocumentPage]);
}
