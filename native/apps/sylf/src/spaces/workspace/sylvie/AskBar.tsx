// Talking to Sylvie while she is on the canvas. It sits in the Command Center's shelf, beside the tools on a wide screen and above them
// on a narrower one, so it is never a second bar floating over the canvas. What it sends goes into the same conversation as her window.
// Beside Send, the student chooses how hard she thinks and what she includes (`SylvieChoicesButton`); the choice is written on the button
// when the bar is wide enough, and the bar never grows taller for it.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Platform, View } from "react-native";
import { Button, IconButton, Text, TextField, useTheme } from "@sylf/design-system";
import { SylvieChoicesButton } from "../../../shell/sylvie/SylvieChoices";
import { holdDock, releaseDock } from "../dock-hover";
import { useSylvieCanvas } from "./SylvieCanvasContext";
import { SeeStrip } from "./SeeStrip";

export const ASK_BAR_HEIGHT = 52;
/** The narrowest the ask bar gets beside the Command Center. */
export const ASK_BESIDE_MIN_WIDTH = 260;
/** From this width the choices are written on their button; narrower, the button is an icon, highlighted while something is chosen. */
const SUMMARY_FROM_WIDTH = 400;

export function AskBar({ beside = false }: { beside?: boolean }) {
  const { space } = useTheme();
  const session = useSylvieCanvas();
  const field = useRef<ComponentRef<typeof TextField>>(null);
  const [width, setWidth] = useState(0);
  // "Or say it in your words" on her question, and "Ask about this" on a card, hand the keyboard to this bar.
  const focus = session?.askFocus ?? 0;
  useEffect(() => { if (focus) field.current?.focus(); }, [focus]);
  if (!session) return null;
  const { turn } = session.conversation;
  const answering = session.answering;
  const submit = async () => {
    const asked = session.draft.trim();
    if ((!asked && !session.attachments.length) || turn.working) return;
    session.setDraft("");
    if (!(await session.send(asked))) session.setDraft(asked);
  };
  return (
    // Beside the tools it asks for its own width, which it gives up before the tools do.
    <View testID="sylvie-ask-bar" onLayout={(event) => setWidth(event.nativeEvent.layout.width)} {...(beside && Platform.OS === "web" ? { onMouseEnter: holdDock, onMouseLeave: releaseDock } as object : {})}
      style={beside ? { width: 440, flexShrink: 1, minWidth: ASK_BESIDE_MIN_WIDTH, maxWidth: 520, gap: 2 } : { width: "100%", maxWidth: 560, gap: 2 }}>
      {turn.failure ? <Text variant="caption" tone="critical" testID="sylvie-ask-failure" align="center">{turn.failure}</Text> : null}
      <SeeStrip />
      <TextField ref={field} label={answering ? "Your answer to Sylvie" : "Ask Sylvie"} hideLabel placeholder={answering ? "Your answer…" : "Ask Sylvie or add to this…"} value={session.draft} onChangeText={session.setDraft} testID="sylvie-ask" returnKeyType="send" editable={!turn.working} onSubmitEditing={() => void submit()}
        trailing={<View style={{ flexDirection: "row", alignItems: "center", paddingRight: space.xs }}>
          {/* While answering her question, the words go to her as the answer; the cross makes them an ordinary message again. */}
          {answering ? <IconButton icon="close" size="small" bare label="Not an answer" testID="sylvie-ask-answering-cancel" onPress={() => session.answerInOwnWords(null)} /> : null}
          <SylvieChoicesButton windowId={session.window.id} summary={width >= SUMMARY_FROM_WIDTH} />
          <Button title={answering ? "Answer" : "Send"} size="small" variant="ghost" disabled={(!session.draft.trim() && !session.attachments.length) || turn.working} testID="sylvie-ask-send" onPress={() => void submit()} />
        </View>} />
    </View>
  );
}
