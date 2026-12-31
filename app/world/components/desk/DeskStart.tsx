"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { DEFAULT_MODES, STORAGE_KEY, formatMinutes, modePlan, restoreModes, serializeModes, type StudyMode } from "@/app/settings/modes/components/modes-model";
import { useEscape } from "../kit/escape";
import { JUST_FOCUS, questTarget, subjectTarget, type DeskTarget, type useDeskData } from "./data";
import { StandUp } from "./Hologram";
import styles from "./desk.module.css";

function savedModes(): StudyMode[] {
  try {
    return restoreModes(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_MODES;
  }
}

function shape(mode: StudyMode): string {
  const plan = modePlan(mode);
  if (plan.kind === "open") return "Counts up until you end it";
  const [first] = plan.rounds;
  return `${formatMinutes(first.focus)} focus, ${formatMinutes(first.rest)} break`;
}

const keyOf = (target: DeskTarget) => `${target.subjectId ?? "none"}:${target.questId ?? "none"}`;

export function DeskStart({ title, data, onStart, onStandUp }: {
  title: string;
  data: ReturnType<typeof useDeskData>;
  onStart: (target: DeskTarget) => void;
  onStandUp: () => void;
}) {
  const [modes, setModes] = useState(savedModes);
  const [modeFailed, setModeFailed] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEscape(true, onStandUp);

  const choices = [
    ...data.subjects.map((subject) => ({ label: subject.name, note: "", target: subjectTarget(subject) })),
    ...data.quests.map((quest) => ({ label: quest.title, note: "Quest", target: questTarget(quest) })),
    { label: "Just focus", note: "No subject", target: JUST_FOCUS },
  ];
  const chosen = choices.find((choice) => keyOf(choice.target) === picked) ?? choices[0];
  const mode = modes.find((item) => item.isActive) ?? modes[0];

  // The keyboard starts on the first choice, once the choices are known.
  const settled = data.status !== "loading";
  useEffect(() => {
    if (settled) list.current?.querySelector("button")?.focus();
  }, [settled]);

  const use = (id: string) => {
    const next = modes.map((item) => ({ ...item, isActive: item.id === id }));
    try {
      localStorage.setItem(STORAGE_KEY, serializeModes(next));
      setModes(next);
      setModeFailed(false);
    } catch {
      setModeFailed(true);
    }
  };

  const enter = (target: DeskTarget) => (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) onStart(target);
  };

  return (
    <>
      <h2 className={styles.title}>What are you studying?</h2>
      {data.status === "loading" ? <p className={styles.note} role="status">Loading your subjects</p> : null}
      {data.status === "failed" ? (
        <p className={styles.note} role="alert">
          Could not load your subjects.
          <button type="button" className={styles.button} onClick={data.reload}>Try again</button>
        </p>
      ) : null}
      {data.status === "ready" && !data.subjects.length && !data.quests.length ? (
        <p className={styles.note}>No subjects yet. Add them on the Timer page.</p>
      ) : null}

      <div ref={list} className={styles.choices} role="group" aria-label="What to study">
        {choices.map((choice) => (
          <button
            key={keyOf(choice.target)}
            type="button"
            className={styles.chip}
            aria-pressed={choice === chosen}
            onClick={() => setPicked(keyOf(choice.target))}
            onKeyDown={enter(choice.target)}
          >
            <span>{choice.label}</span>
            {choice.note ? <small>{choice.note}</small> : null}
          </button>
        ))}
      </div>

      <div className={styles.modes} role="group" aria-label="Study mode">
        {modes.map((item) => (
          <button key={item.id} type="button" className={styles.chip} aria-pressed={item.id === mode.id} onClick={() => use(item.id)}>
            {item.name}
          </button>
        ))}
      </div>
      <p className={styles.note}>{modeFailed ? "Could not save the mode on this device." : shape(mode)}</p>

      <div className={styles.controls}>
        <button type="button" className={styles.primary} onClick={() => onStart(chosen.target)}>Start</button>
        <StandUp onStandUp={onStandUp} />
      </div>
      <p className={styles.place}>{title}</p>
    </>
  );
}
