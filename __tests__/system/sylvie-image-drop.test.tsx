import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ImageDropOverlay, useImageDrop } from "@/app/components/system/chat/ImageDrop";

function Zone({ onFiles, enabled = true }: { onFiles: (files: File[]) => void; enabled?: boolean }) {
  const drop = useImageDrop(onFiles, enabled);
  return <div data-testid="zone" {...drop.dropProps}><ImageDropOverlay visible={drop.dragging} /><p>messages</p></div>;
}
const shot = new File(["png"], "screenshot.png", { type: "image/png" });
const transfer = (files: File[]) => ({ dataTransfer: { types: ["Files"], files, dropEffect: "none" } });

describe("dropping images on Sylvie's chat", () => {
  it("shows the overlay while files are over the chat and attaches them on drop", () => {
    const onFiles = vi.fn();
    render(<Zone onFiles={onFiles} />);
    const zone = screen.getByTestId("zone");
    fireEvent.dragEnter(zone, transfer([shot]));
    expect(screen.getByText("Drop to attach")).toBeTruthy();
    fireEvent.drop(zone, transfer([shot]));
    expect(onFiles).toHaveBeenCalledWith([shot]);
    expect(screen.queryByText("Drop to attach")).toBeNull();
  });

  it("keeps the overlay while crossing children and hides it when the files leave", () => {
    render(<Zone onFiles={vi.fn()} />);
    const zone = screen.getByTestId("zone"), child = screen.getByText("messages");
    fireEvent.dragEnter(zone, transfer([shot]));
    fireEvent.dragEnter(child, transfer([shot]));
    fireEvent.dragLeave(child, transfer([shot]));
    expect(screen.getByText("Drop to attach")).toBeTruthy();
    fireEvent.dragLeave(zone, transfer([shot]));
    expect(screen.queryByText("Drop to attach")).toBeNull();
  });

  it("refuses files while Sylvie cannot take them, without letting the browser open them", () => {
    const onFiles = vi.fn();
    render(<Zone onFiles={onFiles} enabled={false} />);
    const zone = screen.getByTestId("zone");
    fireEvent.dragEnter(zone, transfer([shot]));
    expect(screen.queryByText("Drop to attach")).toBeNull();
    const allowed = fireEvent.drop(zone, transfer([shot]));
    expect(allowed).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("adds a drop the composer already took only once", () => {
    const onFiles = vi.fn();
    render(<Zone onFiles={onFiles} />);
    const child = screen.getByText("messages");
    child.addEventListener("drop", (event) => event.preventDefault());
    fireEvent.drop(child, transfer([shot]));
    expect(onFiles).not.toHaveBeenCalled();
  });
});
