// One of Sylvie's cards on the canvas. It has no box: her words sit straight on the dot grid, and a quiet grip on the title row says
// they can be moved. It sits in the world layer under the camera's one transform, so a pan or zoom lays nothing out. The title row
// moves it, on the UI thread like a window's, and the drop is kept by the canvas owner, snapped to the grid, never to be placed again.
// Below the overview zoom it shows only its title, as windows do. Everything inside is the same renderer her window uses.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { GestureDetector, MouseButton, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Activity, Button, Icon, IconButton, Menu, Text, move, useNotice, useTheme, type IconName, type MenuItem, type ViewHandle } from "@sylf/design-system";
import { WORLD, clamp } from "@sylf/spaces";
import { parseInline } from "../../../shell/rich-text/parse";
import { RichText } from "../../../shell/rich-text/RichText";
import { plainText, Spans } from "../../../shell/rich-text/Spans";
import { ChatImage } from "../../../shell/sylvie/ChatImage";
import { SourceList, sourceCount } from "../../../shell/sylvie/SourceList";
import { useCanvasPinch } from "../WorkspaceCanvas";
import { useSylvieCanvas, type PlacedCard } from "./SylvieCanvasContext";
import { canCopy, copyText } from "./copy";
import { branchLabel, stepWords, type AskState } from "./turns";
import type { SylvieSource, SylvieStep } from "@sylf/backend";

/** World points: about 13 points on screen at the overview zoom. */
const OVERVIEW_TITLE = 44;
const KIND_ICON: Record<PlacedCard["kind"], IconName> = { question: "pointer", card: "sylvie", answer: "sylvie", status: "sylvie", proposal: "check", step: "circle", ask: "sylvie", source: "search" };
/** A step's icon says how it is going; the words beside it say the same for a screen reader. */
const STEP_ICON: Record<SylvieStep["status"], IconName> = { pending: "circle", searching: "search", reading: "paper", thinking: "sylvie", done: "check", failed: "warning" };
const webOnly = (style: object) => Platform.select<ViewStyle>({ web: style as ViewStyle, default: {} });

export const SylvieCard = memo(function SylvieCard({ card, overview, zoom }: { card: PlacedCard; overview: boolean; zoom: SharedValue<number> }) {
  const { color, motion, space } = useTheme();
  const session = useSylvieCanvas();
  const notice = useNotice();
  const pinch = useCanvasPinch();
  const x = useSharedValue(card.rect.x);
  const y = useSharedValue(card.rect.y);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const lifted = useSharedValue(0);
  const halted = useSharedValue(false);
  const rest = useRef({ x: card.rect.x, y: card.rect.y });
  const menuAnchor = useRef<ViewHandle>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // The owner is the truth at rest: a place it changes (a first placement, a drop snapped to the grid) is animated to.
  // A card that only now got its place appears there, rather than sliding in from where it waited unseen.
  const wasProvisional = useRef(card.provisional);
  useEffect(() => {
    const appearing = wasProvisional.current || card.provisional;
    wasProvisional.current = card.provisional;
    if (rest.current.x === card.rect.x && rest.current.y === card.rect.y) return;
    rest.current = { x: card.rect.x, y: card.rect.y };
    x.value = appearing ? card.rect.x : move(card.rect.x, motion, "settle");
    y.value = appearing ? card.rect.y : move(card.rect.y, motion, "settle");
  }, [card.rect.x, card.rect.y, card.provisional, motion, x, y]);

  const move_ = session?.move;
  const drop = useCallback((nextX: number, nextY: number) => move_?.(card.key, nextX, nextY), [move_, card.key]);
  const drag = usePanGesture({
    maxPointers: 1,
    minDistance: 2,
    mouseButton: MouseButton.LEFT,
    simultaneousWith: pinch.gesture,
    onActivate: (event) => {
      "worklet";
      startX.value = x.value;
      startY.value = y.value;
      originX.value = event.absoluteX;
      originY.value = event.absoluteY;
      lifted.value = move(1, motion);
      halted.value = false;
    },
    onUpdate: (event) => {
      "worklet";
      if (pinch.pinched.value) halted.value = true;
      if (halted.value) return;
      x.value = clamp(startX.value + (event.absoluteX - originX.value) / zoom.value, 0, WORLD.width - card.rect.width);
      y.value = clamp(startY.value + (event.absoluteY - originY.value) / zoom.value, 0, WORLD.height - 56);
    },
    onDeactivate: (event) => {
      "worklet";
      lifted.value = move(0, motion);
      scheduleOnRN(drop, event.canceled ? startX.value : x.value, event.canceled ? startY.value : y.value);
    },
  });
  const placedStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 1 + lifted.value * 0.01 * motion.amount }] }));
  // Only a full card's height counts for placing: far out it shows only its title, and that height would place the next row too high.
  const onLayout = (event: LayoutChangeEvent) => { if (!overview) session?.reportHeight(card.key, event.nativeEvent.layout.height); };

  const items: MenuItem[] = [
    { key: "ask", label: "Ask about this", icon: "sylvie", onSelect: () => session?.askAbout(spoken) },
    // A local copy of her words in the student's own library. Nothing is sent, and her card stays.
    ...((card.kind === "card" || card.kind === "answer") && !card.open && card.body.trim() ? [{ key: "keep", label: "Keep as note", detail: "A new note with this card's words", icon: "notes" as IconName, onSelect: () => void session?.keepAsNote(card) }] : []),
    ...(canCopy && card.kind !== "status" ? [{ key: "copy", label: card.kind === "source" ? "Copy links" : "Copy", icon: "copy" as IconName, onSelect: () => { void copyText(card.kind === "question" || card.kind === "ask" ? card.body : card.kind === "step" ? card.title : card.kind === "source" ? (card.sources ?? []).map((source) => `${source.title}: ${source.url}`).join("\n") : card.title && card.kind === "card" ? `## ${card.title}\n\n${card.body}` : card.body).then((done) => notice(done ? "Copied" : "Couldn't copy that")); } }] : []),
    { key: "hide", label: "Remove from the canvas", detail: "It stays in the conversation", icon: "trash", destructive: true, onSelect: () => session?.hide(card.key) },
  ];
  // No box on the board: her words sit straight on the dot grid, as if written there (owner, Stage 2). A change she proposes keeps a
  // thin accent line beside it, because it waits on the student's Apply.
  const decision = card.kind === "proposal" ? { borderLeftWidth: 2, borderLeftColor: color.accent.line, paddingLeft: space.sm } : null;
  const writing = card.open && card.kind !== "status";
  const titleSpans = useMemo(() => parseInline(card.title), [card.title]);
  const branch = branchLabel(card.branch);
  const spoken = plainText(titleSpans);
  const step = card.kind === "step" ? card.step : undefined;
  const icon = step ? STEP_ICON[step.status] : KIND_ICON[card.kind];
  const iconColor = card.kind === "question" || step?.status === "pending" ? color.inkFaint : step?.status === "failed" ? color.critical.ink : color.accent.ink;

  return (
    <Animated.View testID={`sylvie-canvas-card-${card.key}`} role="group" aria-label={card.kind === "question" ? "Your question" : branch ? `${spoken}, ${branch.replace(" · ", ", ")}` : spoken} onLayout={onLayout}
      aria-hidden={card.provisional || undefined} pointerEvents={card.provisional ? "none" : "auto"}
      style={[{ position: "absolute", left: 0, top: 0, width: card.rect.width, zIndex: 0, opacity: card.provisional ? 0 : 1 }, placedStyle]}>
      <View style={decision}>
        <GestureDetector gesture={drag} userSelect="none">
          <View testID={`sylvie-canvas-bar-${card.key}`} accessible role="button" aria-label={`${spoken}. Drag to move.`}
            style={[{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: space.xs }, webOnly({ cursor: "grab", touchAction: "none" })]}>
            {/* A quiet grip says the words can be picked up and moved, with no box around them. */}
            <Icon name="grip" size={14} color={color.inkFaint} />
            <Icon name={icon} size={14} color={iconColor} />
            {/* Far out, the title is drawn large, like a window's name in the overview, so it can still be read. */}
            {/* Titles are read like her other words, so maths in a title is typeset, not shown as LaTeX. */}
            <Spans spans={titleSpans} variant={overview ? "heading" : "small"} tone={card.kind === "question" ? "soft" : "ink"} numberOfLines={overview || step ? 2 : 1} style={[{ flex: 1, marginLeft: 2, fontWeight: card.kind === "question" ? undefined : "700" }, overview ? { fontSize: OVERVIEW_TITLE, lineHeight: OVERVIEW_TITLE * 1.2 } : null]} />
            {/* Her branch and the card's place in it, so the order to work through them shows wherever the cards are. */}
            {branch && !overview ? <Text variant="caption" tone="accent" numberOfLines={1} testID={`sylvie-card-branch-${card.key}`} style={{ flexShrink: 1, maxWidth: "45%" }}>{branch}</Text> : null}
            {writing && !overview ? <Text variant="caption" tone="soft">Writing…</Text> : null}
            {step && !overview ? <Text variant="caption" tone={step.status === "failed" ? "critical" : "soft"} testID={`sylvie-step-status-${step.id}`}>{stepWords(step)}</Text> : null}
            {overview ? null : <View ref={menuAnchor} collapsable={false} style={{ opacity: 0.6 }}><IconButton icon="more" size="small" bare label={`More for ${spoken}`} testID={`sylvie-canvas-menu-${card.key}`} onPress={() => setMenuOpen(true)} /></View>}
          </View>
        </GestureDetector>
        {overview ? null : (
          <View style={{ paddingLeft: space.lg + 2, paddingTop: space.xs, gap: space.sm }}>
            {card.kind === "question" ? (
              <>
                {card.images?.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>{card.images.map((image) => <ChatImage key={image.index} path={image.url} name={image.name} size={72} />)}</View> : null}
                {card.body && card.body.trim() !== card.title ? <Text variant="small">{card.body}</Text> : null}
              </>
            ) : card.kind === "status" ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>{card.open ? <Activity label={card.body} /> : null}<Text variant="small" tone="soft">{card.body}</Text></View>
            ) : card.kind === "proposal" ? (
              <ProposalBody summary={card.body} />
            ) : step ? (
              <StepBody step={step} sources={card.sources} />
            ) : card.kind === "source" && card.sources ? (
              <SourceList sources={card.sources} testID={`sylvie-source-${card.key}`} />
            ) : card.kind === "ask" && card.ask ? (
              <AskBody ask={card.ask} />
            ) : (
              <>
                <RichText text={card.body} live={card.open} />
                {card.truncated ? <Text variant="caption" tone="soft">This card was too long to show in full.</Text> : null}
                <NoteOfferRow card={card} />
              </>
            )}
          </View>
        )}
      </View>
      <Menu open={menuOpen} anchor={menuAnchor} onClose={() => setMenuOpen(false)} items={items} label={spoken} side="bottom" />
    </Animated.View>
  );
});

/**
 * A step's detail, how many pages she found and read for it (the pages are on the source card beside it), why it did not work, and Try
 * again, which asks her for it again in the same conversation.
 */
function StepBody({ step, sources }: { step: SylvieStep; sources?: readonly SylvieSource[] }) {
  const { space } = useTheme();
  const session = useSylvieCanvas();
  const working = session?.conversation.turn.working ?? false;
  if (!step.detail && !step.note && step.status !== "failed" && !sources?.length) return null;
  return (
    <View style={{ gap: space.xs }}>
      {step.detail ? <Text variant="small" tone="soft">{step.detail}</Text> : null}
      {sources?.length ? <Text variant="caption" tone="soft" testID={`sylvie-step-sources-${step.id}`}>{sourceCount(sources)}</Text> : null}
      {step.note ? <Text variant="caption" tone="soft">{step.note}</Text> : null}
      {step.status === "failed" ? (
        <View style={{ flexDirection: "row" }}>
          <Button title="Try again" size="small" variant="ghost" icon="reset" disabled={working} testID={`sylvie-step-retry-${step.id}`} accessibilityLabel={`Try the step ${step.title} again`} onPress={() => void session?.retry(step)} />
        </View>
      ) : null}
    </View>
  );
}

/** Her question: the choices to tap, "Or say it in your words", and, once answered, the answer under it. */
function AskBody({ ask }: { ask: AskState }) {
  const { space } = useTheme();
  const session = useSylvieCanvas();
  const working = session?.conversation.turn.working ?? false;
  const { question } = ask;
  const open = ask.answerable && !working;
  const waiting = session?.answering?.id === question.id;
  return (
    <View testID={`sylvie-ask-${question.id}`} style={{ gap: space.sm }}>
      <Spans spans={parseInline(question.text)} variant="body" />
      {open && question.choices.length ? (
        <View role="group" aria-label="Choices" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {question.choices.map((choice, index) => <Button key={choice} title={choice} size="small" variant="quiet" testID={`sylvie-ask-choice-${index}`} onPress={() => void session?.answer(question, choice)} />)}
        </View>
      ) : null}
      {open && question.allowFree ? (
        <View style={{ flexDirection: "row" }}>
          <Button title={waiting ? "Type your answer below" : "Or say it in your words"} size="small" variant="ghost" disabled={waiting} testID="sylvie-ask-own-words" onPress={() => session?.answerInOwnWords(question)} />
        </View>
      ) : null}
      {ask.answer ? <Text variant="small" tone="soft" testID={`sylvie-ask-answer-${question.id}`}>You answered: {ask.answer}</Text> : null}
    </View>
  );
}

/**
 * "Add to my note": a card she wrote beside an open note can be added to the end of it. It is a local proposal: nothing is written until the
 * student presses Apply, and then only by the note's own editor. Not now sets it aside on this card.
 */
function NoteOfferRow({ card }: { card: PlacedCard }) {
  const { space } = useTheme();
  const session = useSylvieCanvas();
  const offer = session?.noteOffer(card) ?? null;
  if (!session || !offer || offer.state === "declined") return null;
  if (offer.state === "added") return <Text variant="caption" tone="soft" testID={`sylvie-note-added-${card.key}`}>Added to {offer.title}</Text>;
  return (
    <View testID={`sylvie-note-offer-${card.key}`} role="group" aria-label={`Add this to ${offer.title}?`} style={{ gap: space.xs }}>
      <Text variant="small" tone="soft">Add this to “{offer.title}”?</Text>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button title="Apply" size="small" variant="emphasis" testID="sylvie-note-apply" onPress={() => session.addToNote(card)} />
        <Button title="Not now" size="small" testID="sylvie-note-decline" onPress={() => session.declineNote(card)} />
      </View>
    </View>
  );
}

/** A change she proposed: applied only when the student presses Apply, exactly as the server signed it. */
function ProposalBody({ summary }: { summary: string }) {
  const { space } = useTheme();
  const session = useSylvieCanvas();
  const turn = session?.conversation.turn;
  if (!turn) return null;
  return (
    <View testID="sylvie-canvas-proposal" style={{ gap: space.sm }}>
      <Text variant="small">{summary}</Text>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button title={turn.confirming ? "Applying" : "Apply"} size="small" variant="emphasis" disabled={turn.confirming} testID="sylvie-canvas-confirm" onPress={() => void turn.confirm()} />
        <Button title="Not now" size="small" disabled={turn.confirming} testID="sylvie-canvas-dismiss" onPress={turn.dismiss} />
      </View>
    </View>
  );
}
