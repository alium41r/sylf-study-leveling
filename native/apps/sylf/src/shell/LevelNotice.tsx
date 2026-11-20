// A level-up is one quiet line, once. The number is the server's, read after a session settles, and nothing here computes what it paid. It waits for
// Focus Space / Quiet Mode to end rather than interrupt it, and a level seen at start-up is the baseline, never an announcement.
import { useEffect, useRef } from "react";
import { useNotice } from "@sylf/design-system";
import { useFocusQuiet } from "./focus/distraction/FocusQuietContext";
import { useFocusEnvironmentOpen } from "./focus/environment";
import { useStats } from "./live";

export function LevelNotice() {
  const stats = useStats();
  const focusing = useFocusEnvironmentOpen();
  const { quietMode, deferNotice, drainDeferred } = useFocusQuiet();
  const notice = useNotice();
  const seen = useRef<{ who: number | undefined; level: number } | null>(null);
  const suppressed = focusing || quietMode;

  useEffect(() => {
    if (!suppressed) {
      const queued = drainDeferred();
      for (const message of queued) notice(message);
    }
  }, [drainDeferred, notice, suppressed]);

  useEffect(() => {
    if (!stats) return;
    if (!seen.current || seen.current.who !== stats.id) {
      seen.current = { who: stats.id, level: stats.level };
      return;
    }
    if (stats.level > seen.current.level) {
      seen.current.level = stats.level;
      const text = `You reached level ${stats.level}.`;
      if (suppressed) deferNotice(text);
      else notice(text);
    } else if (stats.level < seen.current.level) {
      seen.current.level = stats.level;
    }
  }, [stats, suppressed, deferNotice, notice]);

  return null;
}
