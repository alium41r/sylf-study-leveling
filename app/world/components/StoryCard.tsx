"use client";

import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { Button, Marker } from "@/app/components/aloft/ui";
import type { WorldProgress } from "@/lib/world/contracts";
import { CHAPTERS } from "@/lib/world/story/chapters";
import { JOBS } from "@/lib/world/story/jobs";
import { readStored, store } from "../preferences";
import { chapterTasks, count, share, type Words } from "./story";
import { Surface, Tool } from "./kit";
import styles from "../story.module.css";

export function daysLeft(dueAt: string): string {
  const hours = (new Date(dueAt).getTime() - Date.now()) / 3_600_000;
  if (hours <= 0) return "time is up";
  if (hours < 24) return `${Math.max(1, Math.round(hours))} h left`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} left`;
}

/** Whether there is anything for the card to say: what the HUD asks before giving it room. */
export function useStoryCard(userKey: string, progress: WorldProgress | undefined) {
  const chapter = progress?.chapter ?? 0;
  const key = `sylf:world:${userKey}:story-hidden`;
  const [hidden, setHidden] = useState(() => Number(readStored(key) ?? 0));
  const written = CHAPTERS[chapter - 1];
  return {
    wanted: !!progress && hidden !== chapter && (!!written || !!progress.job),
    dismiss: () => {
      store(key, String(chapter));
      setHidden(chapter);
    },
  };
}

/** The story's next step, in one line until it is opened. */
export function StoryCard({ progress, words, open, onOpen, onBook, onHide }: {
  progress: WorldProgress; words: Words; open: boolean; onOpen: (open: boolean) => void; onBook: () => void; onHide: () => void;
}) {
  const chapter = CHAPTERS[progress.chapter - 1];
  const tasks = chapterTasks(progress, words);
  const next = tasks.find((task) => !task.done);
  const job = progress.job && JOBS.find((entry) => entry.id === progress.job!.id);
  const waiting = !!chapter && !progress.startedAt;
  const locked = !!chapter && !progress.levelMet;
  const line = waiting ? "Your book is waiting" : locked ? `Opens at level ${chapter.level}` : progress.ready ? "The page is ready" : next?.label;
  const plain = !waiting && !locked && !progress.ready && !!next;

  return (
    <Surface as="section" className={styles.step} aria-label="Story">
      <header>
        <p>{chapter ? <><span data-instrument>{chapter.number}</span> {chapter.title}</> : "Your job"}</p>
        <Tool label="Hide until the next chapter" side="left" icon={<X size={14} aria-hidden="true" />} onClick={onHide} />
      </header>
      {chapter ? (
        plain ? (
          <Button variant="ghost" size="small" className={styles.stepNext} aria-expanded={open} onClick={() => onOpen(!open)}>
            <Marker />
            <span className={styles.stepLabel}>{next.label}</span>
            {next.amount ? <span className={styles.amount} data-instrument>{next.amount}</span> : null}
            <ChevronDown size={14} aria-hidden="true" data-flip={open || undefined} />
          </Button>
        ) : (
          <Button variant={progress.ready && !waiting ? "emphasis" : "ghost"} size="small" className={styles.stepNext} onClick={onBook}>
            <Marker />
            <span className={styles.stepLabel}>{line}</span>
          </Button>
        )
      ) : null}
      {chapter && !waiting && !locked ? (
        <span className={styles.bar} role="img" aria-label={`Chapter ${count(Math.round(share(tasks) * 100))} percent done`}>
          <i style={{ width: `${share(tasks) * 100}%` }} />
        </span>
      ) : null}
      {open && plain ? (
        <>
          <ul className={styles.tasks}>
            {tasks.map((task) => (
              <li key={task.id} data-done={task.done || undefined}>
                <span className={styles.box} aria-hidden="true">{task.done ? "✓" : ""}</span>
                <span>
                  {task.label}<span className={styles.srOnly}>{task.done ? ", done" : ", not done"}</span>
                  {task.done ? null : <small>{task.amount ? <><span data-instrument>{task.amount}</span>. </> : null}{task.hint}</small>}
                </span>
              </li>
            ))}
          </ul>
          <Button size="small" onClick={onBook}>Open the Book</Button>
        </>
      ) : null}
      {job && progress.job ? (
        <p className={styles.jobLine}>{job.title}: {progress.job.ready ? "ready to hand in" : daysLeft(progress.job.dueAt)}</p>
      ) : null}
    </Surface>
  );
}
