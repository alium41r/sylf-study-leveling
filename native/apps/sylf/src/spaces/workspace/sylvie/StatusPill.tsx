// The line at the top of the canvas while Sylvie is there: what she is doing in a few words, and three quiet word buttons (Stop while
// she works, Follow, and Window to put her back in her window), all on one centred line. It sits below the shell's top bar, and the
// canvas keeps cards clear of it (its height is in the frame's insets).
import { View } from "react-native";
import { Marker, Press, Text, useTheme } from "@sylf/design-system";
import { useSylvieCanvas } from "./SylvieCanvasContext";

export const PILL_HEIGHT = 40;

function Action({ label, hint, onPress, testID, on }: { label: string; hint: string; onPress: () => void; testID: string; on?: boolean }) {
  const { shape, space } = useTheme();
  return (
    <Press testID={testID} label={hint} role="button" onPress={onPress} minHit={36} radius={shape.radius.full} bodyStyle={{ height: 28, paddingHorizontal: space.sm, alignItems: "center", justifyContent: "center" }}>
      <Text variant="caption" tone={on ? "accent" : "soft"}>{label}</Text>
    </Press>
  );
}

export function StatusPill({ top }: { top: number }) {
  const { color, space, surface } = useTheme();
  const session = useSylvieCanvas();
  if (!session) return null;
  const { turn } = session.conversation;
  // While one of her steps is under way, the pill says which ("Working on Find the topics"), even after some words have arrived.
  const onStep = turn.steps.some((step) => step.status === "searching" || step.status === "reading" || step.status === "thinking");
  const label = turn.working ? (onStep && turn.status ? turn.status : turn.text ? "Writing" : turn.status ?? "Thinking") : turn.failure ? "That didn't work" : "Sylvie";
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top, alignItems: "center" }}>
      <View testID="sylvie-pill" role="toolbar" aria-label="Sylvie on the canvas" style={[surface("float", "full"), { height: PILL_HEIGHT, flexDirection: "row", alignItems: "center", gap: 2, paddingLeft: space.md, paddingRight: space.xs, maxWidth: "92%" }]}>
        <View aria-hidden style={{ width: 14, height: 14, alignItems: "center", justifyContent: "center", marginRight: space.xs }}>
          {turn.working ? <Marker breathing /> : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color.accent.mote }} />}
        </View>
        <Text variant="small" numberOfLines={1} testID="sylvie-pill-label" aria-live="polite" style={{ flexShrink: 1, marginRight: space.sm }}>{label}</Text>
        <View aria-hidden style={{ width: 1, height: 16, backgroundColor: color.line, marginHorizontal: 2 }} />
        {turn.working ? <Action label="Stop" hint="Stop Sylvie" testID="sylvie-pill-stop" onPress={session.stop} /> : null}
        <Action label={session.follow ? "Following" : "Follow"} hint={session.follow ? "Stop following Sylvie" : "Follow Sylvie"} testID="sylvie-follow" on={session.follow} onPress={() => session.setFollow(!session.follow)} />
        <Action label="Window" hint="Back to a window" testID="sylvie-to-window" onPress={session.backToWindow} />
      </View>
    </View>
  );
}
