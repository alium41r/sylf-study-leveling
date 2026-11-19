// Sylvie's controls while she is on the canvas: two small icon buttons at the top right, under the shell's own icons there (Follow, which
// keeps the camera on her, and back to her window). While she works, her status words and Stop sit beside them, on the same side. It
// used to be a centred line of words ("Sylvie · Follow · Window"); the owner asked for it out of the middle (Stage 6). The canvas keeps
// cards clear of the band it sits in (its height is in the frame's insets).
import { View } from "react-native";
import { IconButton, Marker, Text, Tooltip, useTheme, type IconName } from "@sylf/design-system";
import { useSylvieCanvas } from "./SylvieCanvasContext";

export const PILL_HEIGHT = 40;

/**
 * One icon in the bar, centred in it. The tooltip's own wrapper sits at the top of whatever holds it, so each control is held by a view that
 * is centred itself: before, the icons sat a few points high in the bar (owner, Stage 6).
 */
function Control({ icon, label, onPress, testID, on }: { icon: IconName; label: string; onPress: () => void; testID: string; on?: boolean }) {
  return (
    <View testID={`${testID}-slot`} style={{ alignSelf: "center", justifyContent: "center" }}>
      <Tooltip text={label} side="bottom">
        {(tooltip) => <IconButton {...tooltip} icon={icon} size="small" bare active={on} label={label} testID={testID} onPress={onPress} />}
      </Tooltip>
    </View>
  );
}

export function StatusPill({ top, right }: { top: number; right: number }) {
  const { space, surface } = useTheme();
  const session = useSylvieCanvas();
  if (!session) return null;
  const { turn } = session.conversation;
  // While one of her steps is under way, the words say which ("Working on Find the topics"), even after some words have arrived.
  const onStep = turn.steps.some((step) => step.status === "searching" || step.status === "reading" || step.status === "thinking");
  const label = onStep && turn.status ? turn.status : turn.text ? "Writing" : turn.status ?? "Thinking";
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", right, top, left: 0, alignItems: "flex-end" }}>
      <View testID="sylvie-pill" role="toolbar" aria-label="Sylvie on the canvas" style={[surface("float", "full"), { height: PILL_HEIGHT, flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: space.xs, maxWidth: "60%" }]}>
        {turn.working ? (
          <>
            <View aria-hidden style={{ width: 14, height: 14, alignItems: "center", justifyContent: "center", marginLeft: space.sm }}><Marker breathing /></View>
            <Text variant="small" numberOfLines={1} testID="sylvie-pill-label" aria-live="polite" style={{ flexShrink: 1, marginHorizontal: space.xs }}>{label}</Text>
            <Control icon="stop" label="Stop Sylvie" testID="sylvie-pill-stop" onPress={session.stop} />
          </>
        ) : null}
        <Control icon="follow" label={session.follow ? "Stop following Sylvie" : "Follow Sylvie"} testID="sylvie-follow" on={session.follow} onPress={() => session.setFollow(!session.follow)} />
        <Control icon="float" label="Back to a window" testID="sylvie-to-window" onPress={session.backToWindow} />
      </View>
    </View>
  );
}
