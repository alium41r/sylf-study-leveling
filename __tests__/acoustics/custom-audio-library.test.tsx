/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CustomAudioLibrary } from "@/app/components/acoustics/CustomAudioLibrary";
import { CustomAudioContext, CustomAudioContextType } from "@/app/components/CustomAudioContext";

function customAudio(overrides: Partial<CustomAudioContextType> = {}): CustomAudioContextType {
  return {
    library: [],
    activeTrackId: null,
    activeEntry: null,
    isPlaying: false,
    duration: 0,
    volume: 80,
    loop: false,
    isLoading: false,
    error: null,
    importFile: vi.fn(),
    playTrack: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    togglePlay: vi.fn(),
    setActiveTrackId: vi.fn(),
    playNextTrack: vi.fn(),
    playPreviousTrack: vi.fn(),
    seek: vi.fn(),
    restart: vi.fn(),
    setVolume: vi.fn(),
    toggleMute: vi.fn(),
    toggleLoop: vi.fn(),
    renameTrack: vi.fn(),
    removeTrack: vi.fn(),
    refreshLibrary: vi.fn(),
    subscribeToTime: () => () => {},
    getCurrentTime: () => 30,
    ...overrides,
  };
}

const entry = {
  id: "lofi",
  title: "Lofi Rain Beats",
  originalFilename: "lofi-rain.mp3",
  mimeType: "audio/mpeg",
  sizeBytes: 3145728,
  duration: 180,
  dateAdded: "2026-09-24T00:00:00.000Z",
};

const show = (context: CustomAudioContextType) =>
  render(
    <CustomAudioContext.Provider value={context}>
      <CustomAudioLibrary />
    </CustomAudioContext.Provider>
  );

describe("imported sounds library", () => {
  it("asks for a first import when empty", () => {
    show(customAudio());
    expect(screen.getByText("No audio yet")).toBeDefined();
    expect(screen.getByRole("button", { name: "Import your first audio file" })).toBeDefined();
  });

  it("plays, renames and deletes a track", () => {
    const context = customAudio({ library: [entry] });
    show(context);
    fireEvent.click(screen.getByRole("button", { name: "Play Lofi Rain Beats" }));
    expect(context.playTrack).toHaveBeenCalledWith("lofi");
    fireEvent.click(screen.getByRole("button", { name: "Rename Lofi Rain Beats" }));
    const title = screen.getByRole("textbox", { name: "Rename track title" });
    fireEvent.change(title, { target: { value: "Rain" } });
    fireEvent.keyDown(title, { key: "Enter" });
    expect(context.renameTrack).toHaveBeenCalledWith("lofi", "Rain");
  });

  it("asks before deleting", () => {
    const context = customAudio({ library: [entry] });
    show(context);
    fireEvent.click(screen.getByRole("button", { name: "Remove Lofi Rain Beats" }));
    expect(context.removeTrack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete Lofi Rain Beats" }));
    expect(context.removeTrack).toHaveBeenCalledWith("lofi");
  });

  it("seeks, restarts and loops the current track", () => {
    const context = customAudio({ library: [entry], activeTrackId: "lofi", activeEntry: entry, duration: 180 });
    show(context);
    fireEvent.change(screen.getByRole("slider", { name: "Seek position in track" }), { target: { value: "90" } });
    expect(context.seek).toHaveBeenCalledWith(90);
    fireEvent.click(screen.getByRole("button", { name: "Restart track" }));
    expect(context.restart).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Loop track" }));
    expect(context.toggleLoop).toHaveBeenCalled();
  });
});
