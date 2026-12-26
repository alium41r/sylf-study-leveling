import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { GET as prefGET, PATCH as prefPATCH } from "@/app/api/focus-backgrounds/preference/route";
import { prisma } from "@/lib/prisma";
import * as authServer from "@/lib/auth-server";
import * as supabaseStorage from "@/lib/supabase-storage";
import {
  validateBackgroundDimensions,
  validateCustomBackgroundDimensions,
  extractImageDimensions,
} from "@/lib/image-dimensions";
import { SettingsProvider } from "@/app/components/SettingsContext";
import { FocusBackgroundsSettingsScreen } from "@/app/settings/focus-backgrounds/components/FocusBackgroundsSettingsScreen";
import { FocusBackgroundPicker } from "@/app/focus/components/FocusBackgroundPicker";
import type { UseFocusBackgroundReturn } from "@/app/focus/hooks/useFocusBackground";
import type { FocusBackgroundClient } from "@/lib/focus-background-client";
import type { UserFocusBackgroundClient } from "@/lib/focus-background-types";
import { DEFAULT_FOCUS_TIMER_CUSTOMIZATION } from "@/lib/focus-timer-customization";

const mocks = vi.hoisted(() => ({
  environment: {} as UseFocusBackgroundReturn,
}));

vi.mock("@/app/focus/hooks/useFocusBackground", () => ({
  useFocusBackground: () => mocks.environment,
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: 1 } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/settings/focus-backgrounds",
}));

function makePngHeader(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

const desktopOfficial: FocusBackgroundClient = {
  id: 10,
  categoryId: 2,
  name: "Grass Meadow",
  storagePath: "grass.webp",
  viewport: "desktop",
  width: 1920,
  height: 1080,
  aspectRatio: 16 / 9,
  focalX: 0.5,
  focalY: 0.5,
  timerPosition: "center",
  sortOrder: 0,
  isActive: true,
  publicUrl: "/grass.webp",
};

const mobileOfficial: FocusBackgroundClient = {
  id: 11,
  categoryId: 2,
  name: "Rainy Alley",
  storagePath: "alley-mobile.webp",
  viewport: "mobile",
  width: 1080,
  height: 1920,
  aspectRatio: 9 / 16,
  focalX: 0.5,
  focalY: 0.5,
  timerPosition: "center",
  sortOrder: 1,
  isActive: true,
  publicUrl: "/alley-mobile.webp",
};

const mobilePersonal: UserFocusBackgroundClient = {
  id: 22,
  userId: 1,
  name: "Phone Sunset",
  viewport: "mobile",
  width: 1080,
  height: 1920,
  aspectRatio: 9 / 16,
  focalX: 0.5,
  focalY: 0.5,
  timerPosition: "auto",
  layoutKey: "classic",
  fileSize: 2048,
  mimeType: "image/webp",
  createdAt: "2026-12-26T00:00:00Z",
  signedUrl: "/phone-sunset.webp",
};

const desktopPersonal: UserFocusBackgroundClient = {
  id: 21,
  userId: 1,
  name: "Desktop Coast",
  viewport: "desktop",
  width: 1920,
  height: 1080,
  aspectRatio: 16 / 9,
  focalX: 0.5,
  focalY: 0.5,
  timerPosition: "auto",
  layoutKey: "classic",
  fileSize: 2048,
  mimeType: "image/webp",
  createdAt: "2026-12-26T00:00:00Z",
  signedUrl: "/desktop-coast.webp",
};

function makeEnv(currentViewport: "desktop" | "mobile"): UseFocusBackgroundReturn {
  return {
    catalog: {
      categories: [
        {
          id: 2,
          slug: "landscape",
          name: "Landscapes",
          layoutKey: "classic",
          sortOrder: 0,
          isActive: true,
          backgrounds: [desktopOfficial, mobileOfficial],
        },
      ],
    },
    currentViewport,
    activeSource: "classic",
    activeCategory: {
      id: 0,
      slug: "classic-sylf",
      name: "Classic Sylf",
      layoutKey: "classic",
      sortOrder: 0,
      isActive: true,
      backgrounds: [],
    },
    activeBackground: null,
    activeCustomBackground: null,
    customBackgrounds: [desktopPersonal, mobilePersonal],
    customBackgroundQuota: { used: 2, max: 10 },
    customBackgroundsError: null,
    isLoadingCatalog: false,
    isLoadingCustomBackgrounds: false,
    isPreloadingImage: false,
    isClassic: true,
    layoutKey: "classic",
    loadError: null,
    syncError: null,
    isPickerOpen: false,
    openPicker: vi.fn(),
    closePicker: vi.fn(),
    togglePicker: vi.fn(),
    selectBackground: vi.fn().mockResolvedValue(true),
    selectCustomBackground: vi.fn().mockResolvedValue(true),
    refreshCustomBackgrounds: vi.fn().mockResolvedValue(undefined),
    clearLoadError: vi.fn(),
    clearSyncError: vi.fn(),
    onImageDeliveryError: vi.fn(),
    timerCustomization: DEFAULT_FOCUS_TIMER_CUSTOMIZATION,
    updateTimerCustomization: vi.fn(),
    resolveBackdrop: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value() {
      this.setAttribute("open", "");
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value() {
      this.removeAttribute("open");
    },
  });
});

describe("Mobile & desktop backdrop dimension validation", () => {
  it("accepts portrait mobile wallpapers (1080x1920, 720x1280) for mobile viewport and rejects them for desktop", () => {
    const mobileDims = extractImageDimensions(makePngHeader(1080, 1920));
    expect(mobileDims?.isRecommended9x16).toBe(true);
    expect(validateBackgroundDimensions(mobileDims, "mobile").ok).toBe(true);
    expect(validateCustomBackgroundDimensions(mobileDims, "image/png", "mobile").ok).toBe(true);
    expect(validateBackgroundDimensions(mobileDims, "desktop").ok).toBe(false);
  });

  it("accepts landscape desktop wallpapers (1920x1080) for desktop viewport and rejects them for mobile", () => {
    const desktopDims = extractImageDimensions(makePngHeader(1920, 1080));
    expect(desktopDims?.isRecommended16x9).toBe(true);
    expect(validateBackgroundDimensions(desktopDims, "desktop").ok).toBe(true);
    expect(validateBackgroundDimensions(desktopDims, "mobile").ok).toBe(false);
  });

  it("enforces portrait max dimensions (4320x7680) and 35MP cap for mobile uploads", () => {
    const portrait4k = extractImageDimensions(makePngHeader(2160, 3840));
    expect(validateCustomBackgroundDimensions(portrait4k, "image/webp", "mobile").ok).toBe(true);
    const portraitTooTall = extractImageDimensions(makePngHeader(2000, 8000));
    expect(validateCustomBackgroundDimensions(portraitTooTall, "image/webp", "mobile").ok).toBe(false);
  });
});

describe("Preference API strict viewport enforcement", () => {
  it("rejects equipping a mobile backdrop on the desktop viewport slot", async () => {
    vi.spyOn(authServer, "getSession").mockResolvedValueOnce({ userId: 10 } as never);
    vi.spyOn(prisma.focusBackground, "findUnique").mockResolvedValueOnce({
      id: 11,
      name: "Rainy Alley",
      viewport: "mobile",
      isActive: true,
      category: { id: 2, slug: "landscape", isActive: true },
    } as never);

    const req = new NextRequest("http://localhost/api/focus-backgrounds/preference", {
      method: "PATCH",
      body: JSON.stringify({ source: "official", backgroundId: 11, viewport: "desktop" }),
    });
    const res = await prefPATCH(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/mobile viewport/i);
  });

  it("rejects equipping a desktop custom backdrop on the mobile viewport slot", async () => {
    vi.spyOn(authServer, "getSession").mockResolvedValueOnce({ userId: 10 } as never);
    vi.spyOn(prisma.userFocusBackground, "findFirst").mockResolvedValueOnce({
      id: 21,
      userId: 10,
      name: "Desktop Coast",
      viewport: "desktop",
      storagePath: "10/coast.webp",
      width: 1920,
      height: 1080,
      aspectRatio: 16 / 9,
      createdAt: new Date("2026-12-26T00:00:00Z"),
    } as never);

    const req = new NextRequest("http://localhost/api/focus-backgrounds/preference", {
      method: "PATCH",
      body: JSON.stringify({ source: "custom", backgroundId: 21, viewport: "mobile" }),
    });
    const res = await prefPATCH(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/desktop viewport/i);
  });

  it("equips a mobile custom backdrop strictly into the mobile slot", async () => {
    vi.spyOn(authServer, "getSession").mockResolvedValueOnce({ userId: 10 } as never);
    vi.spyOn(prisma.userFocusBackground, "findFirst").mockResolvedValueOnce({
      id: 22,
      userId: 10,
      name: "Phone Sunset",
      viewport: "mobile",
      storagePath: "10/sunset-mobile.webp",
      width: 1080,
      height: 1920,
      aspectRatio: 9 / 16,
      focalX: 0.5,
      focalY: 0.5,
      timerPosition: "auto",
      layoutKey: "classic",
      fileSize: 2048,
      mimeType: "image/webp",
      createdAt: new Date("2026-12-26T00:00:00Z"),
    } as never);
    vi.spyOn(supabaseStorage, "getUserBackgroundSignedUrl").mockResolvedValueOnce({
      signedUrl: "https://signed.example/sunset-mobile.webp",
    });
    const updateSpy = vi.spyOn(prisma.user, "update").mockResolvedValueOnce({
      focusBackgroundPreferenceVersion: 5,
    } as never);

    const req = new NextRequest("http://localhost/api/focus-backgrounds/preference", {
      method: "PATCH",
      body: JSON.stringify({ source: "custom", backgroundId: 22, viewport: "mobile" }),
    });
    const res = await prefPATCH(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.viewport).toBe("mobile");
    expect(body.customBackground.viewport).toBe("mobile");
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          mobileFocusBackgroundSource: "custom",
          selectedMobileFocusBackgroundId: null,
          selectedMobileCustomBackgroundId: 22,
        }),
      })
    );
  });

  it("resolves mobile preference independently via GET ?viewport=mobile", async () => {
    vi.spyOn(authServer, "getSession").mockResolvedValueOnce({ userId: 10 } as never);
    vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
      id: 10,
      mobileFocusBackgroundSource: "official",
      selectedMobileFocusBackgroundId: 11,
      selectedMobileCustomBackgroundId: null,
      focusBackgroundPreferenceVersion: 4,
      selectedMobileFocusBackground: {
        id: 11,
        viewport: "mobile",
        isActive: true,
        category: { slug: "landscape", isActive: true },
      },
      selectedMobileCustomBackground: null,
    } as never);

    const req = new NextRequest("http://localhost/api/focus-backgrounds/preference?viewport=mobile");
    const res = await prefGET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.viewport).toBe("mobile");
    expect(body.source).toBe("official");
    expect(body.backgroundId).toBe(11);
  });
});

describe("System Hub Backdrops viewport gating UI", () => {
  it("on desktop viewport: equips desktop backdrops, lets user add mobile backdrops, and blocks equipping mobile backdrops", async () => {
    mocks.environment = makeEnv("desktop");
    render(
      <SettingsProvider>
        <FocusBackgroundsSettingsScreen />
      </SettingsProvider>
    );

    // Default desktop rail shows Grass Meadow (desktop), not Rainy Alley (mobile).
    expect(screen.getByRole("button", { name: "Preview Grass Meadow" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preview Rainy Alley" })).toBeNull();

    // Switch rail to Mobile to view & add mobile backdrops.
    fireEvent.click(screen.getByRole("radio", { name: "Mobile" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview Rainy Alley" }));
    expect(screen.getByRole("region", { name: "Backdrop preview" })).toHaveAttribute(
      "data-backdrop-viewport",
      "mobile"
    );

    // Equipping a mobile backdrop on desktop viewport is blocked.
    const lockedBtn = screen.getByRole("button", { name: "Mobile only" });
    expect(lockedBtn).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Use" })).toBeNull();

    // Opening "Add backdrop" from the Mobile Yours rail defaults the editor to Mobile.
    fireEvent.click(screen.getByRole("radio", { name: "Yours" }));
    fireEvent.click(screen.getByRole("button", { name: "Add backdrop" }));
    const dialog = screen.getByRole("dialog", { name: "Add a backdrop" });
    expect(dialog).toHaveTextContent("9:16 portrait · 720×1280+");
    expect(dialog).toHaveTextContent("Equips on mobile viewports only");
  });

  it("on mobile viewport: equips mobile backdrops and blocks equipping desktop backdrops", async () => {
    mocks.environment = makeEnv("mobile");
    render(
      <SettingsProvider>
        <FocusBackgroundsSettingsScreen />
      </SettingsProvider>
    );

    // Default mobile rail shows Rainy Alley (mobile), not Grass Meadow (desktop).
    expect(screen.getByRole("button", { name: "Preview Rainy Alley" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preview Grass Meadow" })).toBeNull();

    // Mobile backdrop CAN be equipped on mobile viewport.
    fireEvent.click(screen.getByRole("button", { name: "Preview Rainy Alley" }));
    fireEvent.click(screen.getByRole("button", { name: "Use" }));
    await waitFor(() =>
      expect(mocks.environment.selectBackground).toHaveBeenCalledWith("landscape", mobileOfficial)
    );

    // Switch rail to Desktop: desktop backdrop CANNOT be equipped on mobile viewport.
    fireEvent.click(screen.getByRole("radio", { name: "Desktop" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview Grass Meadow" }));
    const lockedBtn = screen.getByRole("button", { name: "Desktop only" });
    expect(lockedBtn).toBeDisabled();
  });
});

describe("FocusBackgroundPicker viewport filtering", () => {
  it("shows only backdrops matching the active viewport (mobile hides desktop, desktop hides mobile)", () => {
    const env = makeEnv("mobile");
    const { rerender } = render(
      <FocusBackgroundPicker
        isOpen
        onClose={vi.fn()}
        catalog={env.catalog}
        activeCategory={env.catalog.categories[0]}
        activeBackground={null}
        isClassic={false}
        isPreloadingImage={false}
        loadError={null}
        onSelectBackground={vi.fn().mockResolvedValue(true)}
        userCustomBackgrounds={env.customBackgrounds}
        activeSource="official"
        activeCustomBackground={null}
        onSelectCustomBackground={vi.fn().mockResolvedValue(true)}
        currentViewport="mobile"
      />
    );

    expect(screen.getByText("Rainy Alley")).toBeInTheDocument();
    expect(screen.queryByText("Grass Meadow")).toBeNull();

    rerender(
      <FocusBackgroundPicker
        isOpen
        onClose={vi.fn()}
        catalog={env.catalog}
        activeCategory={env.catalog.categories[0]}
        activeBackground={null}
        isClassic={false}
        isPreloadingImage={false}
        loadError={null}
        onSelectBackground={vi.fn().mockResolvedValue(true)}
        userCustomBackgrounds={env.customBackgrounds}
        activeSource="official"
        activeCustomBackground={null}
        onSelectCustomBackground={vi.fn().mockResolvedValue(true)}
        currentViewport="desktop"
      />
    );

    expect(screen.getByText("Grass Meadow")).toBeInTheDocument();
    expect(screen.queryByText("Rainy Alley")).toBeNull();
  });
});
