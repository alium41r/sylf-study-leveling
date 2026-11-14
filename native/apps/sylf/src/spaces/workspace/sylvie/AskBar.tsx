// Talking to Sylvie while she is on the canvas. It sits in the Command Center's shelf, just above the tools, so it tucks away with them
// and is never a second bar floating over the canvas. What it sends goes into the same conversation as her window.
import { View } from "react-native";
import { Button, Text, TextField, useTheme } from "@sylf/design-system";
import { useSylvieCanvas } from "./SylvieCanvasContext";

export const ASK_BAR_HEIGHT = 52;

export function AskBar() {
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
    <View testID="sylvie-ask-bar" style={{ width: "100%", maxWidth: 560, gap: 2 }}>
      {turn.failure ? <Text variant="caption" tone="critical" testID="sylvie-ask-failure" align="center">{turn.failure}</Text> : null}
      <TextField label="Ask Sylvie" hideLabel placeholder="Ask Sylvie or add to this…" value={session.draft} onChangeText={session.setDraft} testID="sylvie-ask" returnKeyType="send" editable={!turn.working} onSubmitEditing={() => void submit()}
        trailing={<View style={{ paddingRight: space.xs }}><Button title="Send" size="small" variant="ghost" disabled={!session.draft.trim() || turn.working} testID="sylvie-ask-send" onPress={() => void submit()} /></View>} />
    </View>
  );
}
