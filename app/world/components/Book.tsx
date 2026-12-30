"use client";

import { useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, List, Lock } from "lucide-react";
import { Button, Disclosure, Marker, ProgressBar, Segmented, TextField } from "@/app/components/aloft/ui";
import { rankForLevel } from "@/lib/game-engine";
import { ISLAND_NAMES, type IslandId, type WorldEngine, type WorldPaid, type WorldProgress } from "@/lib/world/contracts";
import { ECHOES } from "@/lib/world/gen/echoes";
import { CHAPTERS, FIRST_PAGE, LETTER_LIMIT, PROMISE_LIMIT, RANK_PAGES } from "@/lib/world/story/chapters";
import { fill } from "@/lib/world/story/progress";
import { SIDE_QUESTS } from "@/lib/world/story/sidequests";
import { useWorld } from "../useWorld";
import { Art, Pixel } from "./Art";
import { Sheet } from "./kit";
import { chapterTasks, share, tasksWith, useAction, type Words } from "./story";
import styles from "../story.module.css";

const ORDER: readonly IslandId[] = ["dawnreach", "home", "library", "market"];
const RANKS = ["E", "D", "C", "B", "A", "S", "NATIONAL", "MONARCH"];
type Tab = "story" | "quests" | "echoes";
const TABS: { value: Tab; label: string }[] = [{ value: "story", label: "Story" }, { value: "quests", label: "Side quests" }, { value: "echoes", label: "Echoes" }];

/** The rank pages this person has earned, once the story is told. */
export function rankPages(progress: WorldProgress) {
  if (progress.chapter <= CHAPTERS.length) return [];
  const reached = Math.max(RANKS.indexOf(progress.rank), RANKS.indexOf(rankForLevel(progress.level)));
  return RANK_PAGES.filter((page) => RANKS.indexOf(page.rank) <= reached);
}

type Entry = { id: string; kind: "first" | "chapter" | "rank"; at: number; label: string; state: "done" | "now" | "later" };

function contents(progress: WorldProgress): Entry[] {
  return [
    { id: "first", kind: "first", at: 0, label: "The first page", state: "done" },
    ...CHAPTERS.map((chapter): Entry => {
      const state = chapter.number < progress.chapter ? "done" : chapter.number === progress.chapter && progress.startedAt ? "now" : "later";
      return { id: `c${chapter.number}`, kind: "chapter", at: chapter.number, label: state === "later" ? "Not written yet" : chapter.title, state };
    }),
    ...rankPages(progress).map((page, i): Entry => ({ id: `r${page.rank}`, kind: "rank", at: i, label: page.title, state: "done" })),
  ];
}

interface BookProps {
  engine: WorldEngine;
  playerName: string;
  onClose: () => void;
  onPaid: (title: string, paid: WorldPaid) => void;
}

/** Two facing pages: what has been written on the left, the page itself on the right. One at a time on narrower screens. */
export function Book({ engine, playerName, onClose, onPaid }: BookProps) {
  const progress = useWorld(engine, (s) => s.story);
  const pet = useWorld(engine, (s) => s.pet.name);
  const promise = useWorld(engine, (s) => s.promise);
  const words: Words = { name: playerName, pet, promise };
  const [tab, setTab] = useState<Tab>("story");
  const entries = contents(progress);
  const current = entries.find((entry) => entry.state === "now")?.id ?? (progress.chapter > CHAPTERS.length ? entries.at(-1)!.id : "first");
  const [chosen, setChosen] = useState<string | null>(null);
  const [listing, setListing] = useState(false);
  const open = entries.find((entry) => entry.id === chosen && entry.state !== "later") ?? entries.find((entry) => entry.id === current)!;
  const readable = entries.filter((entry) => entry.state !== "later");
  const place = readable.indexOf(open);
  const turn = (by: number) => {
    const next = readable[place + by];
    if (next) setChosen(next.id);
  };
  const keys = (event: KeyboardEvent) => {
    if ((event.target as HTMLElement).closest("input, textarea, [role=radiogroup]")) return;
    if (event.key === "ArrowLeft") turn(-1);
    else if (event.key === "ArrowRight") turn(1);
  };

  return (
    <Sheet title="The Book" wide onClose={onClose} className={styles.book}>
      <div className={styles.bookBody} onKeyDown={keys}>
        <Segmented className={styles.ribbons} label="Part of the book" value={tab} options={TABS} onChange={setTab} />
        {tab === "story" ? (
          <div className={styles.spread} data-listing={listing || undefined}>
            <nav className={styles.leaf} data-side="left" aria-label="Contents">
              <ol className={styles.contents}>
                {entries.map((entry) => (
                  <li key={entry.id} data-state={entry.state}>
                    <button type="button" disabled={entry.state === "later"} aria-current={entry.id === open.id ? "page" : undefined}
                      onClick={() => { setChosen(entry.id); setListing(false); }}>
                      <span className={styles.number} data-instrument>{entry.kind === "chapter" ? entry.at : ""}</span>
                      <span>{entry.label}</span>
                      {entry.state === "now" ? <><Marker /><span className={styles.srOnly}>, being written</span></>
                        : entry.state === "later" ? <Lock size={13} aria-hidden="true" />
                        : entry.kind === "chapter" ? <><Check size={14} aria-hidden="true" /><span className={styles.srOnly}>, written</span></> : null}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <article className={styles.leaf} data-side="right" aria-label={open.label}>
              <div key={open.id} className={styles.page}>
                {open.kind === "first" ? <FirstPage engine={engine} progress={progress} promise={promise} onClose={onClose} />
                  : open.kind === "rank" ? <RankPage page={rankPages(progress)[open.at]} words={words} />
                  : open.state === "done" ? <Written at={open.at} words={words} />
                  : <Current engine={engine} progress={progress} words={words} onClose={onClose} onPaid={onPaid} />}
              </div>
              <footer className={styles.turn}>
                <Button size="small" variant="ghost" className={styles.toContents} icon={<List aria-hidden="true" />} onClick={() => setListing(true)}>Contents</Button>
                <Button size="small" variant="ghost" icon={<ChevronLeft aria-hidden="true" />} aria-label="Page before" disabled={place <= 0} onClick={() => turn(-1)} />
                <span data-instrument>{place + 1}</span>
                <Button size="small" variant="ghost" icon={<ChevronRight aria-hidden="true" />} aria-label="Page after" disabled={place >= readable.length - 1} onClick={() => turn(1)} />
              </footer>
            </article>
          </div>
        ) : tab === "quests" ? <Quests progress={progress} words={words} /> : <Echoes engine={engine} />}
      </div>
    </Sheet>
  );
}

function Heading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <header className={styles.heading}>
      <p>{eyebrow}</p>
      <h3>{title}</h3>
    </header>
  );
}

const Prose = ({ paragraphs, words }: { paragraphs: readonly string[]; words: Words }) => (
  <div className={styles.prose}>
    {paragraphs.map((text) => <p key={text}>{fill(text, { ...words, promise: words.promise || "(a space, still waiting)" })}</p>)}
  </div>
);

function Keepsake({ id, name, text }: { id: string; name: string; text: string }) {
  return (
    <aside className={styles.keepsake} aria-label={`Keepsake: ${name}`}>
      <span className={styles.keepsakeArt}><Art sku={id} /></span>
      <span><b>{name}</b><small>{text}</small></span>
    </aside>
  );
}

function Written({ at, words }: { at: number; words: Words }) {
  const chapter = CHAPTERS[at - 1];
  return (
    <>
      {/* A written page keeps its picture beside the title, where it is seen. */}
      <div className={styles.crest}>
        <Heading eyebrow={`Chapter ${chapter.number}`} title={chapter.title} />
        <Vignette chapter={chapter.number} done />
      </div>
      <Prose paragraphs={chapter.page} words={words} />
      <Keepsake {...chapter.keepsake} />
    </>
  );
}

function RankPage({ page, words }: { page: (typeof RANK_PAGES)[number]; words: Words }) {
  return (
    <>
      <Heading eyebrow={`A page for rank ${page.rank}`} title={page.title} />
      <Prose paragraphs={[page.page]} words={words} />
      <Keepsake {...page.keepsake} />
    </>
  );
}

function FirstPage({ engine, progress, promise, onClose }: { engine: WorldEngine; progress: WorldProgress; promise: string; onClose: () => void }) {
  const editable = progress.chapter < CHAPTERS.length;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(promise);
  const tell = () => {
    engine.beginStory();
    onClose();
  };
  if (!progress.startedAt) {
    return (
      <>
        <Heading eyebrow="A book with your name on it" title="The pages are blank" />
        <p className={styles.hand}>{FIRST_PAGE}</p>
        <Button variant="emphasis" onClick={tell}>Open the book</Button>
      </>
    );
  }
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    engine.setPromise(draft.trim());
    setEditing(false);
  };
  return (
    <>
      <Heading eyebrow="Page one" title="In your own hand" />
      <p className={styles.hand}>{FIRST_PAGE}</p>
      <section className={styles.pledge} aria-label="Your promise">
        <h4>What you came here to become</h4>
        {editing || (!promise && editable) ? (
          <form onSubmit={save}>
            <TextField label="I came here to become…" value={draft} maxLength={PROMISE_LIMIT} onChange={setDraft} autoComplete="off" />
            <Button type="submit" variant="emphasis" size="small" disabled={!draft.trim()}>Write it down</Button>
          </form>
        ) : (
          <>
            <p className={styles.hand}>{promise || "Not written."}</p>
            {editable ? <Button size="small" variant="ghost" onClick={() => { setDraft(promise); setEditing(true); }}>Change it</Button> : null}
          </>
        )}
      </section>
      <Button size="small" variant="ghost" onClick={tell}>Hear the opening again</Button>
    </>
  );
}

/** From a third of the way, the book's own certainty starts to give. */
const STRUCK = "did not open it again";

function Draft({ text, done }: { text: string; done: number }) {
  const at = text.indexOf(STRUCK);
  return (
    <blockquote className={styles.draft}>
      {done >= 1 / 3 && at >= 0 ? <>{text.slice(0, at)}<s>{STRUCK}</s>{text.slice(at + STRUCK.length)}</> : text}
    </blockquote>
  );
}

function Current({ engine, progress, words, onClose, onPaid }: {
  engine: WorldEngine; progress: WorldProgress; words: Words; onClose: () => void; onPaid: BookProps["onPaid"];
}) {
  const busy = useWorld(engine, (s) => s.busy);
  const action = useAction();
  const chapter = CHAPTERS[progress.chapter - 1];
  const tasks = chapterTasks(progress, words);
  const last = chapter.number === CHAPTERS.length;
  const finish = async () => {
    const result = await action.run("finish", () => engine.finishChapter());
    if (!result) return;
    if (result.paid) onPaid(`Chapter ${chapter.number} is written`, result.paid);
    onClose();
  };
  return (
    <>
      <Heading eyebrow={`Chapter ${chapter.number}, being written`} title={chapter.title} />
      <p className={styles.about}>{chapter.about}</p>
      {chapter.draft ? <Draft text={fill(chapter.draft, words)} done={share(tasks)} /> : null}
      {!progress.levelMet ? (
        <p className={styles.locked}>
          <Lock size={16} aria-hidden="true" />
          <span>Opens at level <span data-instrument>{chapter.level}</span>. You are level <span data-instrument>{progress.level}</span>. Levels come from study sessions and Sylf quests.</span>
        </p>
      ) : (
        <ul className={styles.pageTasks}>
          {tasks.map((task) => (
            <li key={task.id} data-done={task.done || undefined}>
              <span className={styles.box} aria-hidden="true">{task.done ? "✓" : ""}</span>
              <span>
                {task.label}<span className={styles.srOnly}>{task.done ? ", done" : ", not done"}</span>
                {task.done ? null : <small>{task.hint}</small>}
                {!task.done && task.amount ? <span className={styles.meter}><i style={{ width: `${(task.have / task.need) * 100}%` }} /></span> : null}
              </span>
              {task.amount ? <span className={styles.amount} data-instrument>{task.amount}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {progress.ready ? (
        <Button variant="emphasis" data-autofocus disabled={busy || action.pending !== null} onClick={finish}>
          {action.pending ? "Writing…" : last ? "Leave the book" : "Turn the page"}
        </Button>
      ) : null}
      {/* Under the button, which would otherwise be pushed off the end of the page. */}
      {last ? <Letter engine={engine} /> : null}
      {action.errorFor("finish") ? <p className={styles.error} role="alert">{action.errorFor("finish")}</p> : null}
      <Vignette chapter={chapter.number} />
    </>
  );
}

/** The chapter's picture at the foot of its page: a sketch until the chapter is written, then in colour. */
function Vignette({ chapter, done }: { chapter: number; done?: boolean }) {
  return (
    <span className={styles.vignette} data-done={done || undefined}>
      <Pixel name={`page-${chapter}`} />
    </span>
  );
}

function Letter({ engine }: { engine: WorldEngine }) {
  const letter = useWorld(engine, (s) => s.letter);
  const [draft, setDraft] = useState(letter);
  return (
    <label className={styles.letter}>
      <span>A letter to who you were on the first day</span>
      <textarea value={draft} maxLength={LETTER_LIMIT} rows={6} onChange={(event) => { setDraft(event.target.value); engine.setLetter(event.target.value); }} />
      <small>Saved as you write. <span data-instrument>{draft.length}/{LETTER_LIMIT}</span></small>
    </label>
  );
}

function Leaves({ children }: { children: ReactNode }) {
  return <div className={styles.loose}>{children}</div>;
}

function Quests({ progress, words }: { progress: WorldProgress; words: Words }) {
  const mine = SIDE_QUESTS.filter((quest) => progress.questsDone.includes(quest.id) || progress.quests.some((entry) => entry.id === quest.id));
  if (!mine.length) {
    return <Leaves><p className={styles.blank}>No side stories yet. The merchant on Market Isle has a few on the notice board.</p></Leaves>;
  }
  return (
    <Leaves>
      {mine.map((quest) => {
        const done = progress.questsDone.includes(quest.id);
        const tasks = tasksWith(quest.tasks, progress.quests.find((entry) => entry.id === quest.id)?.tasks ?? [], words);
        return (
          <section key={quest.id} className={styles.story}>
            <span className={styles.keepsakeArt}><Art sku={`quest:${quest.id}`} /></span>
            <div>
              <h3>{quest.title}</h3>
              <p>{quest.begin}</p>
              {done ? <p>{quest.end}</p> : tasks.map((task) => (
                <ProgressBar key={task.id} label={`${task.label}: ${task.amount}`} value={task.have / task.need} />
              ))}
              <small>{done ? "Told to the end" : "Under way. Finish it in the Market."}</small>
            </div>
          </section>
        );
      })}
    </Leaves>
  );
}

function Echoes({ engine }: { engine: WorldEngine }) {
  const found = useWorld(engine, (s) => s.echoes);
  const known = ECHOES.filter((echo) => found.includes(echo.id));
  return (
    <Leaves>
      <p className={styles.blank}><span data-instrument>{known.length}</span> of <span data-instrument>{ECHOES.length}</span> echoes read.</p>
      <ul className={styles.echoes}>
        {known.map((echo) => (
          <li key={echo.id}>
            <Disclosure title={echo.title}><p className={styles.hand}>{echo.text}</p></Disclosure>
          </li>
        ))}
        {ORDER.map((id) => {
          const left = ECHOES.filter((echo) => echo.island === id && !found.includes(echo.id)).length;
          return left ? (
            <li key={id} className={styles.unfound}>
              <span data-instrument>{left}</span> still to find on {id === "home" ? "your island" : ISLAND_NAMES[id]}
            </li>
          ) : null;
        })}
      </ul>
    </Leaves>
  );
}
