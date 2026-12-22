import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "./components/AuthProvider";
import { ThemeProvider } from "./components/ThemeProvider";
import { AloftProvider } from "./components/aloft/AloftProvider";
import { DEFAULT_PRESET_ID, THEME_PRESETS, aloftFontFaceCss, compileTheme } from "@/lib/aloft";
import { ALOFT_BOOT_SCRIPT } from "@/lib/aloft/boot";
import { SUPER_SIMPLE_BOOT_SCRIPT } from "@/lib/super-simple";
import { SylfAppShell } from "./components/SylfAppShell";
import { GlobalSystemWrapper } from "./components/GlobalSystemWrapper";

// First paint, before any script: the default theme in both polarities, keyed by the attribute the boot script sets from the
// person's last theme or the browser's color scheme. The boot script then overrides these with the person's own.
const declarations = (mode: "light" | "dark") => Object.entries(compileTheme(THEME_PRESETS[DEFAULT_PRESET_ID].axes, { mode }).vars).map(([name, value]) => `${name}:${value}`).join(";");
const ALOFT_FONT_FACES = aloftFontFaceCss();
const ALOFT_DEFAULT_STYLES = `html[data-surface-polarity="light"]{${declarations("light")}}html[data-surface-polarity="dark"]{${declarations("dark")}}`;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_PRESETS[DEFAULT_PRESET_ID].axes.groundDay },
    { media: "(prefers-color-scheme: dark)", color: THEME_PRESETS[DEFAULT_PRESET_ID].axes.groundNight },
  ],
};

export const metadata: Metadata = {
  title: "Sylf — Study Leveling",
  applicationName: "Sylf",
  description:
    "Sylf turns your coursework and exam prep into structured AI quests, XP, ranks, and cognitive stat growth. Join the early access waitlist.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Sylf",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  openGraph: {
    title: "Sylf — Study Leveling",
    description:
      "Turn every study hour into rank & progression. AI quests, XP, streaks, and cognitive stat growth.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full"
      suppressHydrationWarning
    >
      <head suppressHydrationWarning>
        <style id="aloft-fonts" dangerouslySetInnerHTML={{ __html: ALOFT_FONT_FACES }} />
        <style id="aloft-defaults" dangerouslySetInnerHTML={{ __html: ALOFT_DEFAULT_STYLES }} />
        <script id="sylf-theme-init" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: ALOFT_BOOT_SCRIPT }} />
        <script id="sylf-simple-init" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SUPER_SIMPLE_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full w-full" suppressHydrationWarning>
        <ThemeProvider>
          <AloftProvider>
            <AuthProvider>
              <GlobalSystemWrapper>
                <SylfAppShell>
                  {children}
                </SylfAppShell>
              </GlobalSystemWrapper>
            </AuthProvider>
          </AloftProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
