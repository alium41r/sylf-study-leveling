// A conversation with Sylvie. With an account she answers for real, as she types: the turn runs on `useSylvieTurn` (through `useSylvieConversation`,
// shared with Sylvie on the canvas), which reads the route the web uses, so quotas, tools, confirmations and every model choice stay on the server, and a
// proposal she makes is previewed here and applied only when the person confirms it. Her replies are drawn by `SylvieMessage`: cards become titled
// sections, and drawings, charts, flashcards and quizzes are drawn only from checked payloads. The Assistant layout puts this window beside the main
// tool. In the free Canvas layout she can leave the window for the canvas (`presence` in this window's tool state); the canvas draws the same thread.
import { useRef, useState } from "react";
import { type ComponentRef } from "react";
import { ScrollView, View } from "react-native";
import { Button, EmptyState, IconButton, Select, Text, TextField, useTheme, useWindowClass } from "@sylf/design-system";
import { useLiveBackend } from "../../../shell/backend";
import { useWorkspaceModel, useWorkspaceState } from "../../../shell/context";
import type { Backend, ChatImage as ChatImageRecord, PickedFile } from "@sylf/backend";
import { ChatImage } from "../../../shell/sylvie/ChatImage";
import { SylvieChoicesButton, SylvieChosen } from "../../../shell/sylvie/SylvieChoices";
import { SylvieMessage } from "../../../shell/sylvie/SylvieMessage";
import { putSylvieOnCanvas } from "../sylvie/presence";
import { useSylvieConversation } from "./sylvie-conversation";
import { pickImages } from "../../../shell/files/pick";
import { ToolLoading, ToolPage, type ToolProps } from "./shared";

function PersonBubble({ text, images }: { text: string; images?: ChatImageRecord[] }) {
  const { color, shape, space } = useTheme();
  return (
    <View style={{ alignSelf: "flex-end", maxWidth: "86%", gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: shape.radius.md, backgroundColor: color.selected }}>
      {images?.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>{images.map((image) => <ChatImage key={image.index} path={image.url} name={image.name} size={96} />)}</View> : null}
      {text ? <Text variant="small">{text}</Text> : null}
    </View>
  );
}

function LiveSylvie({ backend, window, patch }: ToolProps & { backend: Backend }) {
  const { color, space } = useTheme();
  const model = useWorkspaceModel();
  const workspace = useWorkspaceState();
  const { size } = useWindowClass();
  const { loading, threads: list, threadId, shown, live, turn, send: sendTurn, switchTo } = useSylvieConversation(backend, window, patch);
  const [text, setText] = useState("");
  const [attached, setAttached] = useState<PickedFile[]>([]);
  const [pickFailure, setPickFailure] = useState<string | null>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  // Sylvie can live on the canvas only in the free Canvas layout on a wide screen; anywhere else she stays a window and says so.
  const canvasAllowed = workspace.layout === "free" && size !== "compact";
  const onCanvas = window.state.presence === "canvas";

  const send = async () => {
    const asked = text.trim();
    const sending = attached;
    if ((!asked && !sending.length) || turn.working) return;
    setText(""); setAttached([]); setPickFailure(null);
    if (!(await sendTurn(asked, sending))) { setText(asked); setAttached(sending); }
  };
  const limits = backend.reads.sylvieImages;
  const attach = async () => {
    const room = limits.limit - attached.length;
    if (room <= 0 || turn.working) return;
    const picked = await pickImages(room).catch(() => []);
    const tooBig = picked.filter((file) => file.size !== undefined && file.size > limits.bytes);
    setPickFailure(tooBig.length ? `Each image must be ${Math.round(limits.bytes / 1024 / 1024)} MB or less.` : null);
    setAttached((old) => [...old, ...picked.filter((file) => !tooBig.includes(file))].slice(0, limits.limit));
  };
  if (loading) return <ToolLoading />;
  const empty = !shown.length && !live;
  const offered = turn.proposal && (!turn.working || turn.confirming) ? turn.proposal : null;
  const failure = pickFailure ?? turn.failure;
  const column = { width: "100%" as const, maxWidth: 680, alignSelf: "center" as const };
  return (
    <View style={{ flex: 1 }}>
      <View style={[column, { paddingHorizontal: space.md, paddingTop: space.sm, flexDirection: "row", gap: space.sm, alignItems: "center", justifyContent: "flex-end" }]}>
        {/* "New" is offered from the first conversation on: with only one, there was no way to start a second from her window. */}
        {list.length ? <><View style={{ flex: 1, minWidth: 0 }}><Select label="Conversation" hideLabel value={String(threadId)} options={list.map((item) => ({ value: String(item.id), label: item.title }))} onChange={(value) => switchTo(Number(value))} /></View><Button title="New" size="small" variant="ghost" onPress={() => switchTo(null)} /></> : null}
        {canvasAllowed ? <IconButton icon="grid" size="small" bare label="Put Sylvie on the canvas" testID="sylvie-to-canvas" disabled={turn.working} onPress={() => putSylvieOnCanvas(model, window.id)} /> : null}
      </View>
      {onCanvas && !canvasAllowed ? <View style={[column, { paddingHorizontal: space.md }]}><Text variant="caption" tone="soft" testID="sylvie-canvas-later">{workspace.layout === "free" ? "Sylvie goes back on the canvas when the window is wider." : "Sylvie goes back on the canvas when you return to the Canvas layout."}</Text></View> : null}
      <ToolPage ref={scroller} onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={[column, { flexGrow: 1, justifyContent: empty ? "center" : "flex-start", padding: space.md, gap: space.lg }]}>
        {empty ? <View testID="sylvie-empty"><EmptyState compact icon="sylvie" title="Ask Sylvie" message="Get help with your plan, your progress or what you’re studying." /></View> : null}
        {shown.map((message, index) => (message.type === "USER" ? <PersonBubble key={message.id} text={message.content} images={message.attachments} /> : (
          // A reply she wrote on the canvas shows its steps and question here too. Her question can be answered while it is the newest message.
          <SylvieMessage key={message.id} text={message.content} testID="sylvie-reply" steps={message.steps} question={message.question} sources={message.sources}
            onAnswer={message.question && !message.question.answer && index === shown.length - 1 && !live && !turn.working ? (words) => void sendTurn(words, [], { answering: message.question!.id }) : undefined}
            onRetry={turn.working ? undefined : (step) => void sendTurn(`Retry the step ${step.title}`)} />
        )))}
        {live && turn.asked !== null ? <PersonBubble text={turn.asked} /> : null}
        {live ? (turn.text ? <SylvieMessage text={turn.text} live={turn.working} testID="sylvie-streaming" /> : <Text variant="small" tone="soft" testID="sylvie-streaming">{turn.status ?? "Thinking"}</Text>) : null}
        {offered ? <View testID="sylvie-proposal" style={{ gap: space.sm, padding: space.md, borderRadius: 12, borderWidth: 1, borderColor: color.line }}><Text variant="small" tone="soft">Sylvie suggests</Text><Text variant="small">{offered.summary}</Text><View style={{ flexDirection: "row", gap: space.sm }}><Button title={turn.confirming ? "Applying" : "Apply"} size="small" variant="emphasis" disabled={turn.confirming} testID="sylvie-confirm" onPress={() => void turn.confirm()} /><Button title="Not now" size="small" disabled={turn.confirming} testID="sylvie-dismiss" onPress={turn.dismiss} /></View></View> : null}
      </ToolPage>
      <View style={[column, { paddingHorizontal: space.md, paddingBottom: space.sm, gap: space.xs }]}>
        {failure ? <View testID="sylvie-failure"><Text variant="caption" tone="critical">{failure}</Text></View> : null}
        {attached.length ? (
          <View testID="sylvie-attachments" style={{ gap: space.xs }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
              {attached.map((file, index) => <Button key={`${file.uri}-${index}`} title={file.name.length > 18 ? `${file.name.slice(0, 15)}...` : file.name} size="small" variant="ghost" icon="close" accessibilityLabel={`Remove ${file.name}`} onPress={() => setAttached((old) => old.filter((_, at) => at !== index))} />)}
            </View>
            <Text variant="caption" tone="soft">Sylvie sends attached images to an AI model to read them. Up to {limits.limit}, {Math.round(limits.bytes / 1024 / 1024)} MB each.</Text>
          </View>
        ) : null}
        {/* How hard she thinks and what she includes: chosen with the button in the input row, shown here as chips that can be removed. */}
        <SylvieChosen windowId={window.id} />
        <TextField label="Ask Sylvie" hideLabel placeholder="Ask Sylvie" value={text} onChangeText={setText} testID="sylvie-input" returnKeyType="send" editable={!turn.working} onSubmitEditing={() => void send()} trailing={<View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}><SylvieChoicesButton windowId={window.id} /><IconButton icon="plus" label="Attach an image" bare disabled={turn.working || attached.length >= limits.limit} testID="sylvie-attach" onPress={() => void attach()} /><Button title="Send" size="small" variant="ghost" disabled={(!text.trim() && !attached.length) || turn.working} testID="sylvie-send" onPress={() => void send()} /></View>} />
      </View>
    </View>
  );
}

export default function SylvieTool(props: ToolProps) {
  const backend = useLiveBackend();
  return backend ? <LiveSylvie {...props} backend={backend} /> : null;
}
