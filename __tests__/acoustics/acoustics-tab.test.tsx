/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { AcousticsTab } from "@/app/locker/components/AcousticsTab";
import { CustomAudioContext, CustomAudioContextType } from "@/app/components/CustomAudioContext";

const acoustics = {
  tracks: [] as unknown[],
  activeTrack: null as unknown,
  isPlaying: false,
  masterVolume: 75,
  layerVolumes: { rain: 0, cafe: 30, keyboard: 0, whitenoise: 0 },
  frequencyData: [10, 20, 30, 40, 50, 60, 70, 80],
  playTrack: vi.fn(),
  togglePlay: vi.fn(),
  pause: vi.fn(),
  setMasterVolume: vi.fn(),
  setLayerVolume: vi.fn(),
  playNextTrack: vi.fn(),
  playPreviousTrack: vi.fn(),
};

vi.mock("@/app/components/AcousticsContext", () => ({
  useAcoustics: () => acoustics,
}));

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

describe("Locker Acoustics tab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    acoustics.tracks = [];
    acoustics.activeTrack = null;
    acoustics.isPlaying = false;
  });

  it("shows the fallback soundscapes until the catalog loads and plays one through the context", () => {
    render(<AcousticsTab />);

    const deck = screen.getByRole("region", { name: "Now playing" });
    expect(within(deck).getByText("Forest Wind & Leaves")).toBeDefined();
    expect(within(deck).getByText(/Paused/)).toBeDefined();

    const card = screen.getByRole("button", { name: "Play Ocean Waves & Surf" });
    expect(card.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(card);
    expect(acoustics.playTrack).toHaveBeenCalledWith(expect.objectContaining({ title: "Ocean Waves & Surf" }));
  });

  it("filters by category and marks the selected chip", () => {
    render(<AcousticsTab />);
    const chips = screen.getByRole("group", { name: "Sound categories" });
    const noise = within(chips).getByRole("button", { name: /^Noise/ });
    fireEvent.click(noise);

    expect(noise.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Play Studio White Noise" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Play Ocean Waves & Surf" })).toBeNull();
  });

  it("drives master volume, mute and the ambient layers from the shared controls", () => {
    render(<AcousticsTab />);

    fireEvent.change(screen.getByRole("slider", { name: "Volume" }), { target: { value: "40" } });
    expect(acoustics.setMasterVolume).toHaveBeenCalledWith(40);
    fireEvent.click(screen.getByRole("button", { name: "Mute volume" }));
    expect(acoustics.setMasterVolume).toHaveBeenCalledWith(0);

    const layers = screen.getByRole("complementary", { name: "Ambient layers" });
    fireEvent.click(within(layers).getByRole("button", { name: "Rain & Thunder off" }));
    expect(acoustics.setLayerVolume).toHaveBeenCalledWith("rain", 50);
    fireEvent.click(within(layers).getByRole("button", { name: "Reset" }));
    for (const key of ["rain", "cafe", "keyboard", "brownnoise", "whitenoise"]) {
      expect(acoustics.setLayerVolume).toHaveBeenCalledWith(key, 0);
    }
  });

  it("shows an import prompt when My audio is empty", () => {
    render(<AcousticsTab />);
    fireEvent.click(screen.getByRole("button", { name: /^My audio/ }));
    expect(screen.getByText("No audio yet")).toBeDefined();
    expect(screen.getByRole("button", { name: "Import your first audio file" })).toBeDefined();
  });

  it("switches the deck to custom audio with seek, restart and loop when a local track is active", () => {
    const entry = {
      id: "lofi",
      title: "Lofi Rain Beats",
      originalFilename: "lofi-rain.mp3",
      mimeType: "audio/mpeg",
      sizeBytes: 3145728,
      duration: 180,
      dateAdded: "2026-09-24T00:00:00.000Z",
    };
    const ctx = customAudio({ library: [entry], activeTrackId: "lofi", activeEntry: entry, isPlaying: true, duration: 180 });
    render(
      <CustomAudioContext.Provider value={ctx}>
        <AcousticsTab />
      </CustomAudioContext.Provider>
    );

    const deck = screen.getByRole("region", { name: "Now playing" });
    expect(within(deck).getByText("Lofi Rain Beats")).toBeDefined();
    expect(within(deck).getByRole("slider", { name: "Seek position in track" })).toBeDefined();
    fireEvent.click(within(deck).getByRole("button", { name: "Pause Lofi Rain Beats" }));
    expect(ctx.togglePlay).toHaveBeenCalledTimes(1);
    fireEvent.click(within(deck).getByRole("button", { name: "Loop track" }));
    expect(ctx.toggleLoop).toHaveBeenCalledTimes(1);
    fireEvent.click(within(deck).getByRole("button", { name: "Restart track" }));
    expect(ctx.restart).toHaveBeenCalledTimes(1);
  });
});
