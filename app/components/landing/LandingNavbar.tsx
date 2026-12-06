"use client";

import Link from "next/link";
import { Sun, Moon, Sparkles, LogIn } from "lucide-react";
import { useAloft } from "@/app/components/aloft/AloftProvider";

interface LandingNavbarProps {
  /** When a fixed logged-in banner sits above the navbar, shift it down. */
  hasBanner?: boolean;
}

export default function LandingNavbar({ hasBanner = false }: LandingNavbarProps) {
  const { store, mode } = useAloft();
  const isLightMode = mode === "light";

  const toggleTheme = () => store.setMode(isLightMode ? "dark" : "light");

  return (
    <header
      className={`w-full transition-all duration-300 ${
        hasBanner ? "pt-10" : "pt-6 sm:pt-8"
      } pb-4`}
    >
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 flex items-center justify-between">
        {/* Left: Brand Identity */}
        <Link href="/" className="flex items-center gap-2.5 group select-none">
          <div className="w-8 h-8 rounded-lg bg-accent-primary-dim border border-accent-primary-mid/60 flex items-center justify-center text-accent-text-light group-hover:scale-105 transition-transform duration-200 shadow-sm">
            <Sparkles className="w-4 h-4 text-accent-primary-light" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span
              className="text-xl font-bold tracking-wide text-text-primary"
              style={{ fontFamily: "var(--aloft-font-interface)" }}
            >
              Sylf
            </span>
            <span
              className="text-[11px] font-semibold tracking-wider text-text-muted uppercase"
              style={{ fontFamily: "var(--aloft-font-interface)" }}
            >
              Study Leveling
            </span>
          </div>
        </Link>

        {/* Right: Actions */}
        <div className="flex items-center gap-3">
          {/* Theme Switcher */}
          <button
            onClick={toggleTheme}
            aria-label="Toggle theme mode"
            className="w-8 h-8 rounded-lg border border-border-subtle bg-bg-abyss/80 flex items-center justify-center text-text-secondary hover:text-text-primary hover:border-border-active transition-all cursor-pointer"
          >
            {isLightMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-300" />}
          </button>

          {/* Login Button */}
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold tracking-wider uppercase font-sans border border-border-subtle hover:border-border-active bg-bg-abyss/80 text-text-secondary hover:text-text-primary transition-all cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5 text-accent-primary-light" />
            <span>Log In</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
