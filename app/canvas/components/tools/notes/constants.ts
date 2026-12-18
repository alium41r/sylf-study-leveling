// Constants shared by the document tools and the screen. Kept out of DocumentTool so importing them never pulls the notes editor chunk.

/** Marks a notebook as a whiteboard in its descriptor, so the whiteboard picker (and only it) lists it. */
export const BOARD_EXTENSION = "canvasBoard";

interface HasExtensions { extensions?: Record<string, unknown> }
interface HasDescriptor { view: { descriptor: HasExtensions } }

/** Whether a descriptor, or a library entry carrying one, is a whiteboard. */
export function isBoard(subject: HasExtensions | HasDescriptor | null | undefined): boolean {
  if (!subject) return false;
  const descriptor = "view" in subject ? subject.view.descriptor : subject;
  return descriptor.extensions?.[BOARD_EXTENSION] === true;
}
