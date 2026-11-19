import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import type { StudySessionModel } from "@sylf/spaces";

export function useDistractionTracker(
  session: StudySessionModel,
  options: { enabled: boolean; thresholdSec?: number }
) {
  const { enabled, thresholdSec = 10 } = options;
  const [welcomeBackCount, setWelcomeBackCount] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const handleVisibility = (away: boolean) => {
      const beforeCount = session.state().active?.awayCount ?? 0;
      session.noteAwayState(away, thresholdSec);
      const afterCount = session.state().active?.awayCount ?? 0;
      if (!away && afterCount > beforeCount) {
        setWelcomeBackCount(afterCount);
      }
    };

    const appSub = AppState.addEventListener("change", (next) => {
      handleVisibility(next !== "active");
    });

    if (Platform.OS !== "web" || typeof document === "undefined") {
      return () => appSub.remove();
    }

    const onVisibilityChange = () => handleVisibility(document.hidden);
    const onBlur = () => handleVisibility(true);
    const onFocus = () => handleVisibility(false);

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);

    return () => {
      appSub.remove();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, session, thresholdSec]);

  useEffect(() => {
    if (welcomeBackCount === null) return;
    const timer = setTimeout(() => setWelcomeBackCount(null), 6000);
    return () => clearTimeout(timer);
  }, [welcomeBackCount]);

  return {
    welcomeBackCount,
    dismissWelcomeBack: () => setWelcomeBackCount(null),
  };
}
