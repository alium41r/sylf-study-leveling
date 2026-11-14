// A conversation with Sylvie. With an account she answers for real, as she types: the turn runs on `useSylvieTurn`, the same machinery as quick-ask,
// which reads the route the web uses, so quotas, tools, confirmations and every model choice stay on the server, and a proposal she makes is previewed here
// and applied only when the person confirms it. Her replies are drawn by `SylvieMessage`: cards become titled sections, and drawings, charts, flashcards
// and quizzes are drawn only from checked payloads. The Assistant layout puts this window beside the main tool.
import { useCallback, useMemo, useRef, useState } from "react";
import { type ComponentRef } from "react";
import { ScrollView, View } from "react-native";
import { Button, EmptyState, IconButton, Select, Text, TextField, useTheme } from "@sylf/design-system";
import { useLiveBackend, useOptionalResource } from "../../../shell/backend";
import { toLiveResult } from "../../../shell/live-result";
import type { Backend, ChatImage as ChatImageRecord, PickedFile } from "@sylf/backend";
import { ChatImage } from "../../../shell/sylvie/ChatImage";
import { SylvieMessage } from "../../../shell/sylvie/SylvieMessage";
import { useSylvieTurn } from "../../../shell/sylvie/useSylvieTurn";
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
  const threadsResource = useMemo(() => backend.resources.resource({ key: "sylvie-threads", tags: ["sylvie"], ttlMs: 60_000, load: (signal) => backend.reads.chats(signal) }), [backend]);
  const threads = toLiveResult(useOptionalResource(threadsResource), threadsResource);
  // A window that never chose a thread continues the latest one. "New" stores null, which is a fresh conversation until the server opens one.
  const chosen = window.state.thread;
  const threadId = typeof chosen === "number" ? chosen : chosen === null ? null : threads?.data?.sessions[0]?.id ?? null;
  const messagesResource = useMemo(() => (threadId === null ? null : backend.resources.resource({ key: `sylvie-thread-${threadId}`, tags: ["sylvie"], ttlMs: 60_000, load: async (signal) => (await backend.reads.chatMessages(threadId, signal)).messages.filter((message) => message.type === "USER" || message.type === "INFO").reverse() })), [backend, threadId]);
  const messages = useOptionalResource(messagesResource)?.data ?? [];
  // A proposal she made before this window opened is read back from the thread's last message, so it can still be applied or set aside.
  const last = messages[messages.length - 1];
  const persisted = last && last.type !== "USER" && last.pendingAction && threadId !== null ? { chatId: threadId, token: last.pendingAction.token, summary: last.pendingAction.summary } : null;
  const onSession = useCallback((id: number) => patch({ thread: id }), [patch]);
  const turn = useSylvieTurn(backend, { chatId: threadId, onSession, persisted });
  const [text, setText] = useState("");
  const [attached, setAttached] = useState<PickedFile[]>([]);
  const [pickFailure, setPickFailure] = useState<string | null>(null);
  // How many messages the thread had when the last turn was sent. The live copy of a turn steps aside once the thread's own record of it has loaded.
  const [baseline, setBaseline] = useState<{ thread: number | null; count: number } | null>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  const send = async () => {
    const asked = text.trim();
    const sending = attached;
    if ((!asked && !sending.length) || turn.working) return;
    setText(""); setAttached([]); setPickFailure(null); setBaseline({ thread: threadId, count: messages.length });
    if (!(await turn.send(asked, sending))) { setText(asked); setAttached(sending); }
  };
  const base = baseline === null ? messages.length : baseline.thread === threadId ? baseline.count : 0;
  const recorded = baseline !== null && messages.length >= base + 2;
  const live = turn.working || (turn.asked !== null && !turn.failure && !recorded);
  // While the live copy shows, the thread's own copy of the same turn (the server saves the question first, and a new thread loads mid-turn) waits.
  const shown = live ? messages.slice(0, base) : messages;
  const switchTo = (thread: number | null) => { turn.reset(); setBaseline(null); patch({ thread }); };
  const limits = backend.reads.sylvieImages;
  const attach = async () => {
    const room = limits.limit - attached.length;
    if (room <= 0 || turn.working) return;
    const picked = await pickImages(room).catch(() => []);
    const tooBig = picked.filter((file) => file.size !== undefined && file.size > limits.bytes);
    setPickFailure(tooBig.length ? `Each image must be ${Math.round(limits.bytes / 1024 / 1024)} MB or less.` : null);
    setAttached((old) => [...old, ...picked.filter((file) => !tooBig.includes(file))].slice(0, limits.limit));
  };
  const list = threads?.data?.sessions ?? [];
  if (!threads) return <ToolLoading />;
  const empty = !shown.length && !live;
  const offered = turn.proposal && (!turn.working || turn.confirming) ? turn.proposal : null;
  const failure = pickFailure ?? turn.failure;
  const column = { width: "100%" as const, maxWidth: 680, alignSelf: "center" as const };
  return (
    <View style={{ flex: 1 }}>
      {list.length > 1 ? <View style={[column, { paddingHorizontal: space.md, paddingTop: space.sm, flexDirection: "row", gap: space.sm, alignItems: "center" }]}><View style={{ flex: 1, minWidth: 0 }}><Select label="Conversation" hideLabel value={String(threadId)} options={list.map((item) => ({ value: String(item.id), label: item.title }))} onChange={(value) => switchTo(Number(value))} /></View><Button title="New" size="small" variant="ghost" onPress={() => switchTo(null)} /></View> : null}
      <ToolPage ref={scroller} onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={[column, { flexGrow: 1, justifyContent: empty ? "center" : "flex-start", padding: space.md, gap: space.lg }]}>
        {empty ? <View testID="sylvie-empty"><EmptyState compact icon="sylvie" title="Ask Sylvie" message="Get help with your plan, your progress or what you’re studying." /></View> : null}
        {shown.map((message) => (message.type === "USER" ? <PersonBubble key={message.id} text={message.content} images={message.attachments} /> : <SylvieMessage key={message.id} text={message.content} testID="sylvie-reply" />))}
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
        <TextField label="Ask Sylvie" hideLabel placeholder="Ask Sylvie" value={text} onChangeText={setText} testID="sylvie-input" returnKeyType="send" editable={!turn.working} onSubmitEditing={() => void send()} trailing={<View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}><IconButton icon="plus" label="Attach an image" bare disabled={turn.working || attached.length >= limits.limit} testID="sylvie-attach" onPress={() => void attach()} /><Button title="Send" size="small" variant="ghost" disabled={(!text.trim() && !attached.length) || turn.working} testID="sylvie-send" onPress={() => void send()} /></View>} />
      </View>
    </View>
  );
}

export default function SylvieTool(props: ToolProps) {
  const backend = useLiveBackend();
  return backend ? <LiveSylvie {...props} backend={backend} /> : null;
}
