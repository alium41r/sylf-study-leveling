// @vitest-environment jsdom
// A text box is as tall as it was drawn while its text may be one line: a press in the empty part types at the end of the text.
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PageContentBox from "@/app/notes/components/PageContentBox";
import type { TextBox } from "@/lib/notes/text-boxes";

afterEach(cleanup);
const box = { id: "body", kind: "text", x: 40, y: 40, width: 500, height: 200 } as TextBox;
const props = { box, selected: true, zoom: () => 1, pageWidth: 600, peers: [box], guides: () => {}, onSelect: () => {}, onChange: () => {} };

describe("page content box", () => {
  it("puts the caret at the end of the text when the empty part of a text box is pressed", () => {
    const { container, getByTestId } = render(
      <PageContentBox {...props} enabled>
        <div contentEditable suppressContentEditableWarning data-testid="editor">One line of notes</div>
      </PageContentBox>,
    );
    const frame = container.querySelector("[data-notes-content]")!;
    const pressed = fireEvent.mouseDown(frame);
    expect(pressed).toBe(false); // the press's own focus change is cancelled, so the editor keeps focus
    expect(document.activeElement).toBe(getByTestId("editor"));
    const range = window.getSelection()!.getRangeAt(0);
    expect(range.collapsed).toBe(true);
    expect(getByTestId("editor").contains(range.startContainer)).toBe(true);
  });

  it("leaves presses on the text itself, and boxes that cannot be edited, to the browser", () => {
    const { container, getByTestId } = render(
      <PageContentBox {...props} enabled={false}>
        <div contentEditable suppressContentEditableWarning data-testid="editor">Text</div>
      </PageContentBox>,
    );
    expect(fireEvent.mouseDown(container.querySelector("[data-notes-content]")!)).toBe(true);
    expect(fireEvent.mouseDown(getByTestId("editor"))).toBe(true);
  });
});
