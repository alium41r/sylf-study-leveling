"use client";
// The worksheet generator for one subject: chapters first, then which years the questions come from, how many questions, how
// much practice, how hard, and which layout. Advanced opens the concepts inside the chosen chapters. The engine on the server picks the questions; this screen only
// says what to ask for, and keeps the student's last choices for next time.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarRange, Dices, ListChecks, Minus, Plus, WandSparkles } from "lucide-react";
import { Button, CardGroup, ChipGroup, Disclosure, Segmented, Slider, type Option } from "@/app/components/aloft/ui";
import { apiFetch } from "@/lib/api-transport";
import { readCachedJSON } from "@/lib/client-data-cache";
import { readThrough } from "./use-library-documents";
import type { WorksheetOptions, WorksheetSummary } from "@/lib/resources/worksheets/views";
import { MAX_QUESTIONS, MIN_QUESTIONS, type WorksheetDifficulty, type WorksheetRequestInput, type WorksheetTemplate } from "@/lib/resources/worksheets/contracts";
import type { ResourceSubject } from "@/lib/resources/catalog";
import { countIn, fitYears } from "@/lib/resources/worksheets/years";
import s from "./Worksheets.module.css";
import { BuilderSkeleton, InlineLoading } from "./ResourceSkeletons";

interface Choices {
  paper: string;
  mode: "choose" | "random";
  chapters: string[];
  random: number;
  concepts: string[];
  questions: number;
  practice: number;
  difficulty: WorksheetDifficulty;
  template: WorksheetTemplate;
  answersAt: "chapter" | "end";
  /** First and last year of the sittings to draw from; null for every year in the bank. */
  years: [number, number] | null;
}

const DEFAULTS: Choices = { paper: "all", mode: "choose", chapters: [], random: 2, concepts: [], questions: 12, practice: 5, difficulty: "mixed", template: "question-answer", answersAt: "end", years: null };
const storageKey = (code: string) => `sylf.resources.worksheet-builder.v1:${code}`;

function readChoices(code: string): Choices {
  try {
    const kept = JSON.parse(localStorage.getItem(storageKey(code)) ?? "null") as Partial<Choices> | null;
    if (!kept || typeof kept !== "object") return DEFAULTS;
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : []);
    const int = (v: unknown, min: number, max: number, fallback: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : fallback);
    return {
      paper: typeof kept.paper === "string" && /^(all|\d)$/.test(kept.paper) ? kept.paper : "all",
      mode: kept.mode === "random" ? "random" : "choose",
      chapters: strings(kept.chapters),
      random: int(kept.random, 1, 20, 2),
      concepts: strings(kept.concepts),
      questions: int(kept.questions, MIN_QUESTIONS, MAX_QUESTIONS, 12),
      practice: int(kept.practice, 0, 10, 5),
      difficulty: (["mixed", "easy", "medium", "hard", "challenging"] as const).includes(kept.difficulty as WorksheetDifficulty) ? (kept.difficulty as WorksheetDifficulty) : "mixed",
      template: (["questions", "questions-then-answers", "question-answer"] as const).includes(kept.template as WorksheetTemplate) ? (kept.template as WorksheetTemplate) : "question-answer",
      answersAt: kept.answersAt === "chapter" ? "chapter" : "end",
      years: Array.isArray(kept.years) && kept.years.length === 2 && kept.years.every((y) => Number.isInteger(y) && y >= 2000 && y <= 2100) && kept.years[0] <= kept.years[1] ? [kept.years[0], kept.years[1]] : null,
    };
  } catch {
    return DEFAULTS;
  }
}

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; options: WorksheetOptions };

const DIFFICULTY_OPTIONS: Option<WorksheetDifficulty>[] = [
  { value: "mixed", label: "Mixed" },
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
  { value: "challenging", label: "Challenging" },
];
const TEMPLATE_OPTIONS: Option<WorksheetTemplate>[] = [
  { value: "questions", label: "Questions" },
  { value: "questions-then-answers", label: "Answers after" },
  { value: "question-answer", label: "Answer each" },
];

/** A small picture of each layout: question pages plain, mark-scheme pages tinted. */
function TemplatePicture({ template }: { template: WorksheetTemplate }) {
  const pages = template === "questions" ? ["q", "q", "q"] : template === "questions-then-answers" ? ["q", "q", "a"] : ["q", "a", "q"];
  return (
    <span className={s.picture} aria-hidden="true">
      {pages.map((kind, i) => (
        <span key={i} className={s.miniPage} data-kind={kind}>
          <span />
          <span />
          <span />
        </span>
      ))}
    </span>
  );
}

/** A new seed for each Generate, so asking twice gives two different worksheets. */
function freshSeed(): number {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0] % 2147483647;
}

const practiceWord = (n: number) => (n === 0 ? "Cover" : n <= 3 ? "Light" : n <= 6 ? "Balanced" : n <= 9 ? "Heavy" : "Drill");

const OPTIONS_CACHE = { ttlMs: 60_000, staleMs: 30 * 60_000 } as const;
const optionsUrl = (code: string) => `/api/resources/worksheets/options?subject=${encodeURIComponent(code)}`;

export default function WorksheetBuilder({ subject }: { subject: ResourceSubject }) {
  const router = useRouter();
  const [load, setLoad] = useState<Load>(() => {
    const hit = readCachedJSON<WorksheetOptions>(optionsUrl(subject.code), OPTIONS_CACHE);
    return hit ? { state: "ready", options: hit } : { state: "loading" };
  });
  const [attempt, setAttempt] = useState(0);
  const [choices, setChoices] = useState<Choices>(() => (typeof window === "undefined" ? DEFAULTS : readChoices(subject.code)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<WorksheetSummary[] | null>(null);

  useEffect(() => {
    let live = true;
    // The question bank changes only when papers are added, so the options paint from the account's client cache on a return
    // visit while a quiet refresh runs.
    const show = (options: WorksheetOptions | null) => {
      if (!live) return;
      setLoad((previous) => (options ? { state: "ready", options } : previous.state === "ready" ? previous : { state: "error" }));
    };
    void readThrough<WorksheetOptions>(optionsUrl(subject.code), { ...OPTIONS_CACHE, fresh: attempt > 0, onUpdate: show }).then(show);
    apiFetch("/api/resources/worksheets", { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as { worksheets: WorksheetSummary[] }).worksheets : []))
      .then((list) => live && setMine(list.filter((w) => w.subject === subject.code)))
      .catch(() => live && setMine([]));
    return () => {
      live = false;
    };
  }, [subject.code, attempt]);

  const update = (change: Partial<Choices>) =>
    setChoices((current) => {
      const next = { ...current, ...change };
      try {
        localStorage.setItem(storageKey(subject.code), JSON.stringify(next));
      } catch {
        // Storage may be refused; the choices still work for this visit.
      }
      return next;
    });

  if (load.state === "loading")
    return (
      <InlineLoading label="Loading worksheet generator">
        <BuilderSkeleton />
      </InlineLoading>
    );
  if (load.state === "error")
    return (
      <div className={s.empty} role="alert">
        <p>
          The generator could not load.{" "}
          <button type="button" className={s.link} onClick={() => { setLoad({ state: "loading" }); setAttempt((n) => n + 1); }}>
            Try again
          </button>
        </p>
      </div>
    );

  const { options } = load;
  const span = options.years;
  const range = fitYears(choices.years, span);
  const count = (entry: { questions: number; perYear?: Record<number, number> }) => countIn(entry, range);
  const papers = options.papers.filter((p) => choices.paper === "all" || p.component === choices.paper);
  const visible = papers.flatMap((p) => p.chapters);
  const visibleIds = new Set(visible.map((c) => c.id));
  // Kept choices from another paper filter stay stored but only visible chapters count.
  const chosen = visible.filter((c) => choices.chapters.includes(c.id));
  const available = visible.filter((c) => count(c) > 0);
  const conceptsShown = chosen.flatMap((c) => c.concepts);
  const conceptIds = new Set(conceptsShown.map((c) => c.id));
  const chosenConcepts = choices.concepts.filter((id) => conceptIds.has(id));
  const matching = choices.mode === "random" ? null : chosen.reduce((n, c) => n + count(c), 0);
  const ready = choices.mode === "random" ? available.length > 0 : chosen.length > 0;

  const toggleChapter = (id: string) =>
    update({ chapters: choices.chapters.includes(id) ? choices.chapters.filter((c) => c !== id) : [...choices.chapters.filter((c) => visibleIds.has(c)), id] });
  const toggleConcept = (id: string) =>
    update({ concepts: chosenConcepts.includes(id) ? chosenConcepts.filter((c) => c !== id) : [...chosenConcepts, id] });

  const generate = async () => {
    setBusy(true);
    setError(null);
    const request: WorksheetRequestInput = {
      subject: subject.code,
      papers: choices.paper === "all" ? [] : [choices.paper],
      chapters: choices.mode === "choose" ? chosen.map((c) => c.id) : [],
      randomChapters: choices.mode === "random" ? Math.min(choices.random, available.length) : undefined,
      concepts: choices.mode === "choose" ? chosenConcepts : [],
      questions: choices.questions,
      practice: choices.practice,
      difficulty: choices.difficulty,
      template: choices.template,
      answersAt: choices.answersAt,
      years: range ?? undefined,
      seed: freshSeed(),
    };
    try {
      const response = await apiFetch("/api/resources/worksheets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
      const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
      if (response.ok && body.id) router.push(`/resources/worksheets/${body.id}`);
      else {
        setError(body.error ?? "The worksheet could not be made.");
        setBusy(false);
      }
    } catch {
      setError("The worksheet could not be made. Check your connection.");
      setBusy(false);
    }
  };

  return (
    <div className={s.builder}>
      <section className={`aloft-surface ${s.panel}`} data-level="raised" aria-label="Chapters">
        <div className={s.row}>
          {options.papers.length > 1 ? (
            <Segmented label="Paper" value={choices.paper} options={[{ value: "all", label: "All" }, ...options.papers.map((p) => ({ value: p.component, label: `P${p.component}`, detail: p.name }))]} onChange={(paper) => update({ paper })} />
          ) : null}
          <Segmented
            label="How chapters are chosen"
            value={choices.mode}
            options={[
              { value: "choose", label: "Choose", icon: <ListChecks size={15} aria-hidden="true" /> },
              { value: "random", label: "Random", icon: <Dices size={15} aria-hidden="true" /> },
            ]}
            onChange={(mode) => update({ mode })}
          />
        </div>

        {choices.mode === "random" ? (
          <div className={s.randomRow}>
            <Stepper label="Chapters" value={Math.min(choices.random, Math.max(1, available.length))} min={1} max={Math.max(1, available.length)} onChange={(random) => update({ random })} />
            <span className={s.quiet} title="Weakest first, once Sylf knows your marks">of {available.length}</span>
          </div>
        ) : (
          papers.map((paper) => (
            <div key={paper.component} className={s.paperBlock}>
              {choices.paper === "all" ? <h3 className={s.paperName}>P{paper.component} · {paper.name}</h3> : null}
              <div className={s.chapterGrid}>
                {paper.chapters.map((chapter) => {
                  const on = choices.chapters.includes(chapter.id);
                  const n = count(chapter);
                  return (
                    <button key={chapter.id} type="button" className={s.chapter} aria-pressed={on} disabled={n === 0 && !on} onClick={() => toggleChapter(chapter.id)}>
                      <span className={s.chapterName}>{chapter.name}</span>
                      <span className={s.chapterCount}>{n}</span>
                      {chapter.mastery !== null ? <span className={s.mastery} style={{ ["--m" as string]: `${Math.round(chapter.mastery * 100)}%` }} aria-label={`Mastery ${Math.round(chapter.mastery * 100)}%`} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}

        {choices.mode === "choose" && chosen.length > 0 ? (
          <Disclosure title="Advanced" detail={chosenConcepts.length ? `${chosenConcepts.length} concepts` : "All concepts"}>
            <div className={s.concepts}>
              {chosen.map((chapter) => (
                <div key={chapter.id} className={s.conceptGroup}>
                  <h4>{chapter.name}</h4>
                  <div className={s.conceptList}>
                    {chapter.concepts.map((concept) => (
                      <button key={concept.id} type="button" className={s.concept} aria-pressed={chosenConcepts.includes(concept.id)} disabled={count(concept) === 0 && !chosenConcepts.includes(concept.id)} title={concept.subtopic} onClick={() => toggleConcept(concept.id)}>
                        {concept.name}
                        <span className={s.chapterCount}>{count(concept)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {chosenConcepts.length ? (
                <button type="button" className={s.link} onClick={() => update({ concepts: [] })}>
                  All concepts
                </button>
              ) : null}
            </div>
          </Disclosure>
        ) : null}
      </section>

      <section className={`aloft-surface ${s.panel} ${s.settings}`} data-level="raised" aria-label="Worksheet">
        {span && span[0] < span[1] ? (
          <div className={s.setting}>
            <YearRange span={span} value={range ?? span} onChange={(years) => update({ years: fitYears(years, span) })} />
          </div>
        ) : null}
        <div className={s.setting}>
          <span className={s.label}>Questions</span>
          <Stepper label="Questions" value={choices.questions} min={MIN_QUESTIONS} max={MAX_QUESTIONS} onChange={(questions) => update({ questions })} />
        </div>
        <div className={s.setting}>
          <Slider label="Practice" value={choices.practice} min={0} max={10} step={1} ticks format={(n) => `${n} · ${practiceWord(n)}`} onCommit={(practice) => update({ practice })} />
        </div>
        <div className={s.setting}>
          <span className={s.label}>Difficulty</span>
          <ChipGroup label="Difficulty" value={choices.difficulty} options={DIFFICULTY_OPTIONS} onChange={(difficulty) => update({ difficulty })} />
        </div>
        <div className={s.setting}>
          <span className={s.label}>Layout</span>
          <CardGroup
            label="Layout"
            value={choices.template}
            options={TEMPLATE_OPTIONS}
            onChange={(template) => update({ template })}
            render={(option) => (
              <span className={s.templateCard}>
                <TemplatePicture template={option.value} />
                <span>{option.label}</span>
              </span>
            )}
          />
          {choices.template === "questions-then-answers" ? (
            <Segmented label="Mark schemes" value={choices.answersAt} options={[{ value: "chapter", label: "After each chapter" }, { value: "end", label: "At the end" }]} onChange={(answersAt) => update({ answersAt })} className={s.answersAt} />
          ) : null}
        </div>
      </section>

      <div className={s.generateBar}>
        <span className={s.quiet} aria-live="polite">
          {choices.mode === "random" ? `${Math.min(choices.random, available.length)} random chapter${choices.random === 1 ? "" : "s"}` : chosen.length ? `${matching} questions match` : "Choose chapters"}
        </span>
        <Button variant="solid" icon={<WandSparkles size={16} aria-hidden="true" />} disabled={!ready || busy} onClick={generate}>
          {busy ? "Making…" : "Generate"}
        </Button>
      </div>
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}

      {mine && mine.length > 0 ? (
        <section className={s.mine} aria-label="My worksheets">
          <h2 className={s.sectionTitle}>My worksheets</h2>
          <ul className={s.mineList}>
            {mine.slice(0, 12).map((w) => (
              <li key={w.id}>
                <Link href={`/resources/worksheets/${w.id}`} className={`aloft-surface ${s.mineRow}`} data-level="raised">
                  <span className={s.mineTitle}>{w.title}</span>
                  <span className={s.quiet}>
                    {w.questions} questions · {new Date(w.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Two handles on one track: the first and the last year of the sittings to draw from. */
function YearRange({ span, value, onChange }: { span: [number, number]; value: [number, number]; onChange: (years: [number, number]) => void }) {
  const [from, to] = value;
  const all = from === span[0] && to === span[1];
  const at = (year: number) => `${((year - span[0]) / (span[1] - span[0])) * 100}%`;
  return (
    <div className={s.years} role="group" aria-label="Years">
      <div className={s.yearsHead}>
        <span className={s.label}><CalendarRange size={15} aria-hidden="true" /> Years</span>
        <output data-instrument>{all ? "All" : from === to ? from : `${from}–${to}`}</output>
        {!all ? (
          <button type="button" className={s.link} onClick={() => onChange(span)}>
            All
          </button>
        ) : null}
      </div>
      <div className={s.yearsTrack} style={{ ["--from" as string]: at(from), ["--to" as string]: at(to) }}>
        <input type="range" min={span[0]} max={span[1]} step={1} value={from} aria-label="From year" style={from === span[1] ? { zIndex: 1 } : undefined} onChange={(e) => onChange([Math.min(Number(e.target.value), to), to])} />
        <input type="range" min={span[0]} max={span[1]} step={1} value={to} aria-label="To year" onChange={(e) => onChange([from, Math.max(Number(e.target.value), from)])} />
      </div>
      <div className={s.yearsEnds} aria-hidden="true">
        <span>{span[0]}</span>
        <span>{span[1]}</span>
      </div>
    </div>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <span className={s.stepper} role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus size={15} aria-hidden="true" />
      </button>
      <output aria-live="polite" data-instrument>
        {value}
      </output>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus size={15} aria-hidden="true" />
      </button>
    </span>
  );
}
