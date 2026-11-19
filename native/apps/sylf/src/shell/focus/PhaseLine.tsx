import { modes } from "@sylf/shared";
import { Row, Text } from "@sylf/design-system";
import { useSessionState } from "../context";
import { formatMinutes } from "../../spaces/home/format";

/** Shows the currently configured rhythm name and active phase/block summary without driving a separate clock. */
export function PhaseLine({ light = false }: { light?: boolean }) {
  const { active, length, mode = "countdown", customIntervals } = useSessionState();
  const activeMode = active?.phase?.mode ?? mode;

  let headline = "Countdown";
  let detail: string | null = null;

  if (activeMode === "countdown") {
    const activeLen = active ? active.length : length;
    headline = activeLen === null ? "Stopwatch" : "Countdown";
    detail = activeLen === null ? "No fixed end" : formatMinutes(activeLen);
  } else if (activeMode === "custom") {
    headline = "Custom rhythm";
    if (active?.phase) {
      detail = `${active.phase.label} · Block ${active.phase.round}/${active.phase.rounds}`;
    } else if (customIntervals) {
      detail = `${customIntervals.focusMinutes}m / ${customIntervals.shortBreakMinutes}m`;
    }
  } else {
    const def = modes.studyMode(activeMode);
    headline = def.name;
    if (active?.phase) {
      detail = `${active.phase.label} · Block ${active.phase.round}/${active.phase.rounds}`;
    }
  }

  const lightStyle = light ? { color: "rgba(255, 255, 255, 0.82)" } : undefined;

  return (
    <Row gap="xs" align="center" justify="center">
      <Text variant="caption" tone="soft" style={lightStyle}>
        {headline}
      </Text>
      {detail ? (
        <Text variant="caption" tone="soft" style={lightStyle}>
          · {detail}
        </Text>
      ) : null}
    </Row>
  );
}
