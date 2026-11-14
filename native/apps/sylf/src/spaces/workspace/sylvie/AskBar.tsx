// Talking to Sylvie while she is on the canvas. It sits in the Command Center's shelf, beside the tools on a wide screen and above them
// on a narrower one, so it is never a second bar floating over the canvas. What it sends goes into the same conversation as her window.
import { Platform, View } from "react-native";
import { Button, Text, TextField, useTheme } from "@sylf/design-system";
import { holdDock, releaseDock } from "../dock-hover";
import { useSylvieCanvas } from "./SylvieCanvasContext";

export const ASK_BAR_HEIGHT = 52;
/** The narrowest the ask bar gets beside the Command Center. */
export const ASK_BESIDE_MIN_WIDTH = 260;

export function AskBar({ beside = false }: { beside?: boolean }) {
  const { space } = useTheme();
  const session = useSylvieCanvas();
  if (!session) return null;
  const { turn } = session.conversation;
  const submit = async () => {
    const asked = session.draft.trim();
    if (!asked || turn.working) return;
    session.setDraft("");
    if (!(await session.send(asked))) session.setDraft(asked);
  };
  return (
    // Beside the tools it asks for its own width, which it gives up before the tools do.
    <View testID="sylvie-ask-bar" {...(beside && Platform.OS === "web" ? { onMouseEnter: holdDock, onMouseLeave: releaseDock } as object : {})}
      style={beside ? { width: 440, flexShrink: 1, minWidth: ASK_BESIDE_MIN_WIDTH, maxWidth: 520, gap: 2 } : { width: "100%", maxWidth: 560, gap: 2 }}>
      {turn.failure ? <Text variant="caption" tone="critical" testID="sylvie-ask-failure" align="center">{turn.failure}</Text> : null}
      <TextField label="Ask Sylvie" hideLabel placeholder="Ask Sylvie or add to this…" value={session.draft} onChangeText={session.setDraft} testID="sylvie-ask" returnKeyType="send" editable={!turn.working} onSubmitEditing={() => void submit()}
        trailing={<View style={{ paddingRight: space.xs }}><Button title="Send" size="small" variant="ghost" disabled={!session.draft.trim() || turn.working} testID="sylvie-ask-send" onPress={() => void submit()} /></View>} />
    </View>
  );
}
