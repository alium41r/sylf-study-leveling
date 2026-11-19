// The student's choices for their messages to Sylvie, beside the box they type in (her window's input row and the canvas ask bar): how hard
// she thinks, and what she should make in her replies (owner, 19 November 2026). One small button opens both. What is chosen shows on the
// button ("Diagram +1 · High") where there is room, and in her window as chips that can be removed one by one. Nothing is sent from here:
// `useSylvieConversation` sends the choices with each message, and the server checks them again.
import { useRef, useState } from "react";
import { View } from "react-native";
import { Button, Chip, IconButton, Popover, Segmented, Text, useTheme, type ViewHandle } from "@sylf/design-system";
import { DEFAULT_THINKING, SKILL_CHOICES, SKILL_LIMIT, THINKING_CHOICES, choicesSummary, sylvieSkills, sylvieThinking, useSylvieSkills, useSylvieThinking, type ThinkingChoice } from "./choices";

function ChoicesPanel({ windowId }: { windowId: string }) {
  const { space } = useTheme();
  const thinking = useSylvieThinking();
  const skills = useSylvieSkills(windowId);
  const full = skills.length >= SKILL_LIMIT;
  return (
    <View testID="sylvie-choices-panel" style={{ padding: space.md, gap: space.lg }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label">How hard Sylvie thinks</Text>
        <Segmented<ThinkingChoice> label="How hard Sylvie thinks" value={thinking} onChange={sylvieThinking.set} options={THINKING_CHOICES.map(({ value, label }) => ({ value, label }))} fit />
        <Text variant="caption" tone="soft">{THINKING_CHOICES.find((choice) => choice.value === thinking)!.detail} Kept on this device.</Text>
      </View>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <Text variant="label" style={{ flex: 1 }}>Include in her replies</Text>
          {skills.length ? <Button title="Clear" size="small" variant="ghost" testID="sylvie-skills-clear" onPress={() => sylvieSkills.clear(windowId)} /> : null}
        </View>
        <View role="group" aria-label="What Sylvie includes" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {SKILL_CHOICES.map((choice) => {
            const on = skills.includes(choice.value);
            return <Chip key={choice.value} label={choice.label} icon={choice.icon} selected={on} disabled={!on && full} onPress={() => sylvieSkills.toggle(windowId, choice.value)} />;
          })}
        </View>
        <Text variant="caption" tone="soft">
          {skills.length ? `She includes ${skills.length === 1 ? "this" : "these"} in every reply in this conversation until you clear ${skills.length === 1 ? "it" : "them"}.` : "Nothing picked: she chooses what fits each question."}
        </Text>
      </View>
    </View>
  );
}

/**
 * The button that opens the choices. `summary` writes what is chosen on the button itself, for the canvas ask bar where there are no chips;
 * otherwise the button is an icon, highlighted while something is chosen.
 */
export function SylvieChoicesButton({ windowId, summary: showSummary = false, disabled }: { windowId: string; summary?: boolean; disabled?: boolean }) {
  const anchor = useRef<ViewHandle>(null);
  const [open, setOpen] = useState(false);
  const thinking = useSylvieThinking();
  const skills = useSylvieSkills(windowId);
  const summary = choicesSummary(thinking, skills);
  const hint = summary ? `Chosen: ${summary}` : "How hard Sylvie thinks, and what she includes";
  return (
    <>
      <View ref={anchor} collapsable={false}>
        {summary && showSummary
          ? <Button title={summary} icon="sliders" size="small" variant="ghost" hint={hint} disabled={disabled} testID="sylvie-choices" onPress={() => setOpen(true)} />
          : <IconButton icon="sliders" size="small" bare active={!!summary} label="Sylvie's options" hint={hint} disabled={disabled} testID="sylvie-choices" onPress={() => setOpen(true)} />}
      </View>
      <Popover open={open} anchor={anchor} onClose={() => setOpen(false)} label="Sylvie's options" side="top" width={360}>
        <ChoicesPanel windowId={windowId} />
      </Popover>
    </>
  );
}

/** What is chosen, as chips over her window's input row; each can be removed. Nothing shows while nothing is chosen. */
export function SylvieChosen({ windowId }: { windowId: string }) {
  const { space } = useTheme();
  const thinking = useSylvieThinking();
  const skills = useSylvieSkills(windowId);
  if (!skills.length && thinking === DEFAULT_THINKING) return null;
  const level = THINKING_CHOICES.find((choice) => choice.value === thinking)!;
  return (
    <View testID="sylvie-chosen" role="group" aria-label="Your choices for Sylvie" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
      {thinking !== DEFAULT_THINKING ? <Chip label={`Thinking: ${level.label}`} icon="sylvie" selected onRemove={() => sylvieThinking.set(DEFAULT_THINKING)} /> : null}
      {skills.map((skill) => {
        const choice = SKILL_CHOICES.find((item) => item.value === skill)!;
        return <Chip key={skill} label={choice.label} icon={choice.icon} selected onRemove={() => sylvieSkills.toggle(windowId, skill)} />;
      })}
    </View>
  );
}
