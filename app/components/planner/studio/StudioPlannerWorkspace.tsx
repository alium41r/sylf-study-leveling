"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  FileText,
  Flame,
  GraduationCap,
  History,
  Layers,
  ListTree,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  daysLeft,
  pathPhases,
  presetOf,
  syllabusCoverage,
  type Autonomy,
  type Block,
  type Confidence,
  type KGoal,
  type Reason,
  type StudioSettings,
  type WeekBudget,
  type WhatIf,
} from "@/lib/planner/kernel";
import {
  studioClient,
  type StudioProposal,
  type StudioState,
} from "@/lib/planner/studio-client";
import {
  Button as AloftButton,
  Field as AloftField,
  IconButton as AloftIconButton,
  ProgressBar as AloftProgressBar,
  Segmented as AloftSegmented,
  Slider as AloftSlider,
  Toggle as AloftToggle,
} from "@/app/components/aloft/ui";
import CustomDatePicker from "@/app/components/CustomDatePicker";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import type { SylviePlannerHandoff } from "@/lib/ai/sylvie/planner-bridge";
import { claimPlannerHandoff } from "@/lib/ai/sylvie/planner-handoff-client";
import { AloftSelect, type AloftSelectOption } from "./AloftSelect";
import {
  CONFIDENCE_LABELS,
  COVERAGE_LABELS,
  PRESET_META,
  PRESET_ORDER,
  SYLLABUS_SOURCE_LABEL,
  UNIT_WORD,
  agendaForGoal,
  blockMinutes,
  clockLabel,
  dayLabel,
  estimateText,
  formatMinutes,
  goalProgress,
  hostOfUrl,
  relativeDay,
  sessionLabel,
  type PresetChoice,
} from "./format";
import type {
  StudioActivity,
  StudioLocalPreview,
  WebStudio,
} from "./useWebStudio";
import s from "./StudioPlanner.module.css";

type PlanTab = "plan" | "topics" | "schedule";
type DrawerMode = "settings" | "whatif" | "history" | null;

const STAGE_RAIL = [
  { stage: "read", label: "Your week" },
  { stage: "syllabus", label: "Syllabus" },
  { stage: "path", label: "Study path" },
  { stage: "fit", label: "Calendar" },
  { stage: "check", label: "Checks" },
] as const;

const PRESET_ICONS: Record<PresetChoice, React.ReactNode> = {
  auto: <Sparkles size={14} />,
  exam: <GraduationCap size={14} />,
  course: <BookOpen size={14} />,
  mastery: <Target size={14} />,
  skill: <Flame size={14} />,
  reading: <BookMarked size={14} />,
  assignment: <FileText size={14} />,
};

const PACE_OPTIONS: AloftSelectOption<string>[] = [
  { value: "0", label: "Auto pace", detail: "Sylvie picks a sustainable daily limit" },
  { value: "30", label: "30m / day" },
  { value: "60", label: "1h / day" },
  { value: "90", label: "1.5h / day" },
  { value: "120", label: "2h / day" },
  { value: "180", label: "3h / day" },
  { value: "240", label: "4h / day" },
];

export default function StudioPlannerWorkspace({
  studio,
  embedded = false,
  handoff,
  onHandoffConsumed,
  initialGoal,
  initialPlanKey,
}: {
  studio: WebStudio;
  embedded?: boolean;
  handoff?: SylviePlannerHandoff;
  onHandoffConsumed?: () => void;
  initialGoal?: string;
  initialPlanKey?: string;
}) {
  const router = useRouter();
  const state = studio.state!;
  const proposal = state.proposal;
  const shownModel = proposal?.model ?? state.model;
  const blocks = studio.view?.blocks ?? state.plan.blocks;
  const activeGoals = useMemo(
    () => shownModel.goals.filter((g) => g.status === "active"),
    [shownModel.goals]
  );

  // Explicit view mode so "+ New" ALWAYS switches cleanly to the composer, even with an active proposal.
  const [nav, setNav] = useState<{
    mode: "composer" | "plan";
    key: string | null;
    forProposalId: string | null;
  }>(() => {
    if (initialPlanKey && activeGoals.some((g) => g.key === initialPlanKey)) {
      return { mode: "plan", key: initialPlanKey, forProposalId: null };
    }
    return { mode: "composer", key: null, forProposalId: proposal?.id ?? null };
  });

  // When a brand-new proposal arrives while in plan view (or just submitted), focus its added goal.
  const autoProposalFocus = Boolean(
    proposal && nav.forProposalId !== proposal.id && nav.mode === "plan"
  );
  const viewMode = nav.mode;
  const selectedKey = autoProposalFocus
    ? (proposal!.diff.goals.added[0] ??
        nav.key ??
        proposal!.model.goals.find((g) => g.status === "active")?.key ??
        null)
    : nav.key;

  const [planTab, setPlanTab] = useState<PlanTab>("plan");
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [drawer, setDrawer] = useState<DrawerMode>(null);
  const [inspectedBlockId, setInspectedBlockId] = useState<string | null>(null);

  // Composer state (pre-populated when Sylvie hands off structured fields from chat)
  const f = handoff?.fields;
  const [preset, setPreset] = useState<PresetChoice>(f?.preset ?? "auto");
  const [title, setTitle] = useState(f?.title ?? "");
  const [details, setDetails] = useState(
    f ? (f.notes ?? "") : (handoff?.request ?? initialGoal ?? "")
  );
  const [due, setDue] = useState(f?.due ?? "");
  const [dailyMinutes, setDailyMinutes] = useState<string>(
    f?.minutesPerDay ? String(f.minutesPerDay) : "0"
  );
  const [topicsText, setTopicsText] = useState(f?.topics ?? "");
  const [weakText, setWeakText] = useState(f?.weak ?? "");
  const [levelText, setLevelText] = useState(f?.level ?? "");
  const [foldOpen, setFoldOpen] = useState(
    Boolean(f?.topics || f?.weak || f?.level)
  );
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const paceOptions = useMemo<AloftSelectOption<string>[]>(() => {
    if (dailyMinutes !== "0" && !PACE_OPTIONS.some((o) => o.value === dailyMinutes)) {
      const mins = Number(dailyMinutes);
      if (Number.isFinite(mins) && mins >= 15) {
        return [
          PACE_OPTIONS[0],
          { value: dailyMinutes, label: `${formatMinutes(mins)} / day` },
          ...PACE_OPTIONS.slice(1),
        ];
      }
    }
    return PACE_OPTIONS;
  }, [dailyMinutes]);

  // When Sylvie hands off a completed chat interview with autoGenerate: true, briefly show
  // the populated composer fields and then automatically kick off plan generation once.
  useEffect(() => {
    if (!handoff?.autoGenerate || !handoff.fields) return;
    const fields = handoff.fields;
    const handoffId = handoff.id;
    const currentProposalId = proposal?.id ?? null;
    const timer = window.setTimeout(() => {
      if (!claimPlannerHandoff(handoffId)) return;
      setNav({ mode: "plan", key: null, forProposalId: currentProposalId });
      setPlanTab("plan");
      void studio.addGoal({
        title: fields.title,
        preset: fields.preset ?? "auto",
        due: fields.due ?? null,
        minutesPerDay: fields.minutesPerDay ?? null,
        topics: fields.topics ?? null,
        weak: fields.weak ?? null,
        level: fields.level ?? null,
        notes: fields.notes ?? undefined,
      });
      setTitle("");
      setDetails("");
      setDue("");
      setDailyMinutes("0");
      setTopicsText("");
      setWeakText("");
      setLevelText("");
      setFoldOpen(false);
      onHandoffConsumed?.();
    }, 450);
    return () => window.clearTimeout(timer);
    // Intentionally keyed only to the incoming handoff identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff?.id]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSwitcherOpen((open) => !open);
        return;
      }
      if (e.key !== "Escape") return;
      if (inspectedBlockId) setInspectedBlockId(null);
      else if (drawer) setDrawer(null);
      else if (switcherOpen) setSwitcherOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspectedBlockId, drawer, switcherOpen]);

  const selectedGoal = useMemo(
    () =>
      selectedKey
        ? activeGoals.find((g) => g.key === selectedKey) ?? null
        : activeGoals[0] ?? null,
    [activeGoals, selectedKey]
  );

  const running = studio.activity?.running === true;
  const busy = studio.busy !== null || running;

  const openComposer = () => {
    if (!running) studio.dismissActivity();
    studio.clearPreview();
    setInspectedBlockId(null);
    setSwitcherOpen(false);
    setNav({ mode: "composer", key: null, forProposalId: proposal?.id ?? null });
  };

  const openGoal = (key: string) => {
    setNav({ mode: "plan", key, forProposalId: proposal?.id ?? null });
    setPlanTab("plan");
    setSwitcherOpen(false);
  };

  const handleCreatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedDetails = details.trim();
    const effectiveTitle = trimmedTitle || trimmedDetails.slice(0, 120);
    if (effectiveTitle.length < 2 || busy) return;

    const noteParts = [
      trimmedTitle && trimmedDetails ? trimmedDetails : "",
    ].filter(Boolean);

    setNav({ mode: "plan", key: null, forProposalId: proposal?.id ?? null });
    setPlanTab("plan");

    void studio.addGoal({
      title: effectiveTitle,
      preset,
      due: due || null,
      minutesPerDay: Number(dailyMinutes) > 0 ? Number(dailyMinutes) : null,
      topics: topicsText.trim() || null,
      weak: weakText.trim() || null,
      level: levelText.trim() || null,
      notes: noteParts.join("\n") || undefined,
    });

    setTitle("");
    setDetails("");
    setDue("");
    setDailyMinutes("0");
    setTopicsText("");
    setWeakText("");
    setLevelText("");
    setFoldOpen(false);
    setUploadNotice(null);
  };

  const handleImportFile = async (file: File) => {
    setUploading(true);
    setUploadNotice(null);
    studio.setError(null);
    try {
      const res = await studioClient.importSyllabus(file);
      setTopicsText((prev) =>
        prev.trim() ? `${prev.trim()}\n${res.text}` : res.text
      );
      setUploadNotice(
        res.partial
          ? `Imported from ${file.name} (partial — review below).`
          : `Imported from ${file.name}.`
      );
    } catch (err) {
      studio.setError(
        err instanceof Error ? err.message : "Could not read that file."
      );
    } finally {
      setUploading(false);
    }
  };

  const startFocusForBlock = (block: Block) => {
    const item = shownModel.items.find((i) => i.key === block.item);
    const subject = state.snapshot.subjects.find(
      (sub) => sub.id === item?.subject
    );
    const questId = item?.questId ?? block.questId;
    const params = new URLSearchParams();
    if (questId) params.set("questId", String(questId));
    if (item?.subject) params.set("subjectId", String(item.subject));
    if (subject?.name) params.set("subjectName", subject.name);
    else if (item?.title) params.set("subjectName", item.title);
    const qs = params.toString();
    router.push(qs ? `/focus?${qs}` : "/focus");
  };

  const presetOptions = useMemo<AloftSelectOption<PresetChoice>[]>(
    () =>
      PRESET_ORDER.map((p) => ({
        value: p,
        label: PRESET_META[p].label,
        detail: PRESET_META[p].detail,
        icon: PRESET_ICONS[p],
      })),
    []
  );

  const budgets = (studio.preview?.result.weekBudgets ??
    (proposal && studio.view?.source !== "plan"
      ? proposal.result.weekBudgets
      : state.plan.weekBudgets) ??
    []) as WeekBudget[];

  return (
    <div className={s.root}>
      <div className={s.stage}>
        {/* ── Minimal Header ── */}
        <header className={s.top}>
          <div className={s.brand}>
            {embedded ? <h2>Planner</h2> : <h1>Planner</h1>}
          </div>

          <button
            type="button"
            className={s.switcher}
            aria-haspopup="dialog"
            aria-expanded={switcherOpen}
            onClick={() => setSwitcherOpen((o) => !o)}
          >
            <span>
              {viewMode === "plan" && selectedGoal
                ? selectedGoal.title
                : "Plans"}
            </span>
            <ChevronDown size={13} />
          </button>

          {viewMode === "plan" && (
            <button
              type="button"
              className={s.button}
              disabled={running}
              onClick={openComposer}
            >
              <Plus size={14} />
              <span className={s.topBtnLabel}>New</span>
            </button>
          )}

          <button
            type="button"
            className={s.iconBtn}
            aria-label="Planning settings"
            title="Planning settings"
            onClick={() => setDrawer("settings")}
          >
            <SlidersHorizontal size={15} />
          </button>

          {!embedded && (
            <ImmersiveModeButton
              variant="header-pill"
              className="hidden md:inline-flex"
            />
          )}
        </header>

        {/* ── Plans Switcher Popover ── */}
        {switcherOpen && (
          <>
            <button
              type="button"
              className={s.popScrim}
              aria-label="Close plan switcher"
              onClick={() => setSwitcherOpen(false)}
            />
            <div className={s.pop} role="dialog" aria-label="Plans">
              <nav className={s.popList}>
                {activeGoals.length === 0 ? (
                  <p className={s.popEmpty}>No active plans yet</p>
                ) : (
                  activeGoals.map((g) => (
                    <button
                      type="button"
                      key={g.key}
                      className={s.popItem}
                      aria-current={
                        viewMode === "plan" && selectedGoal?.key === g.key
                          ? "page"
                          : undefined
                      }
                      onClick={() => openGoal(g.key)}
                    >
                      <strong>{g.title}</strong>
                      <small>
                        {g.due ? dayLabel(g.due) : PRESET_META[presetOf(g)].short}
                      </small>
                    </button>
                  ))
                )}
              </nav>
              <button
                type="button"
                className={s.popNew}
                disabled={running}
                onClick={openComposer}
              >
                <Plus size={14} /> New plan
              </button>
            </div>
          </>
        )}

        {/* ── Error & Toast Banners ── */}
        {studio.error && (
          <div className={s.banner} data-tone="bad" role="alert">
            <p>{studio.error}</p>
            <div className={s.bannerActions}>
              <button
                type="button"
                className={s.button}
                onClick={() => void studio.open()}
              >
                <RefreshCw size={13} /> Refresh
              </button>
              <button
                type="button"
                className={s.iconBtn}
                aria-label="Dismiss error"
                onClick={() => studio.setError(null)}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {studio.notice && (
          <div className={s.banner} data-tone="accent" role="status">
            <p>{studio.notice.text}</p>
            <div className={s.bannerActions}>
              {studio.notice.undoable && (
                <button
                  type="button"
                  className={s.button}
                  disabled={busy}
                  onClick={() => void studio.undo()}
                >
                  <RotateCcw size={13} /> Undo
                </button>
              )}
              <button
                type="button"
                className={s.iconBtn}
                aria-label="Dismiss notice"
                onClick={studio.dismissNotice}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* ── Main Surface ── */}
        <div className={s.scroll}>
          {viewMode === "composer" ? (
            /* ── Calm First Page (Study plan composer — desktop, mobile & simple mode) ── */
            <section className={s.intake}>
              <div className={s.intakeInner}>
                <h2 className={s.hello}>Study plan</h2>
                <form onSubmit={handleCreatePlan}>
                  <div className={s.composer}>
                    <input
                      className={s.composerTitle}
                      aria-label="Subject or exam"
                      value={title}
                      maxLength={200}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={PRESET_META[preset].placeholder}
                    />
                    <textarea
                      className={s.composerGoal}
                      aria-label="Details (optional)"
                      rows={3}
                      maxLength={2000}
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      placeholder="Syllabus topics, paper format, weak areas, or target grade… (optional)"
                    />
                    <div className={s.composerBar}>
                      <AloftSelect
                        label="Kind of plan"
                        value={preset}
                        options={presetOptions}
                        onChange={setPreset}
                      />

                      <CustomDatePicker
                        variant="chip"
                        value={due}
                        onChange={setDue}
                        minDate={state.snapshot.today}
                        placeholder={PRESET_META[preset].due}
                      />

                      <AloftSelect
                        label="Daily pace"
                        value={dailyMinutes}
                        options={paceOptions}
                        onChange={setDailyMinutes}
                        icon={<Clock size={13} />}
                      />

                      <button
                        type="button"
                        className={s.chip}
                        data-active={foldOpen}
                        aria-expanded={foldOpen}
                        onClick={() => setFoldOpen((o) => !o)}
                      >
                        <ListTree size={13} /> Topics
                      </button>

                      <div className={s.composerActions}>
                        <button
                          className={s.primary}
                          disabled={
                            busy ||
                            (title.trim().length < 2 &&
                              details.trim().length < 2)
                          }
                          type="submit"
                        >
                          <span>{running ? "Planning…" : "Make plan"}</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className={s.fold} data-open={foldOpen}>
                      <div>
                        <div className={s.foldBody}>
                          <div className={s.field}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                flexWrap: "wrap",
                              }}
                            >
                              <label htmlFor="studio-topics-input">
                                Topics (one per line, or e.g. units 1-8)
                              </label>
                              <label className={s.uploadPill}>
                                <Upload size={12} />
                                <span>
                                  {uploading
                                    ? "Reading…"
                                    : "Import PDF / TXT / Image"}
                                </span>
                                <input
                                  type="file"
                                  accept=".pdf,.txt,.md,application/pdf,text/plain,image/*"
                                  disabled={uploading || busy}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void handleImportFile(f);
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                            </div>
                            <textarea
                              id="studio-topics-input"
                              rows={4}
                              maxLength={4000}
                              value={topicsText}
                              onChange={(e) => setTopicsText(e.target.value)}
                              placeholder={
                                "Kinematics\nDynamics\nWaves & Superposition"
                              }
                            />
                            {uploadNotice && (
                              <span className={s.faint}>{uploadNotice}</span>
                            )}
                          </div>

                          <div className={s.pair}>
                            <label className={s.field}>
                              Weak spots
                              <input
                                value={weakText}
                                maxLength={400}
                                onChange={(e) => setWeakText(e.target.value)}
                                placeholder="e.g. Integration, vectors…"
                              />
                            </label>
                            <label className={s.field}>
                              Board or level
                              <input
                                value={levelText}
                                maxLength={200}
                                onChange={(e) => setLevelText(e.target.value)}
                                placeholder="e.g. CAIE A-Level, AP, MIT…"
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                    </div>
                </form>

                {activeGoals.length > 0 && (
                  <section className={s.recent} aria-label="Active plans">
                    <h3>Plans</h3>
                    <div className={s.recentRow}>
                      {activeGoals.map((g) => {
                        const prog = goalProgress(
                          shownModel,
                          state.snapshot,
                          g.key
                        );
                        return (
                          <button
                            type="button"
                            key={g.key}
                            className={s.recentCard}
                            onClick={() => openGoal(g.key)}
                          >
                            <strong>{g.title}</strong>
                            <small>
                              {prog.items > 0
                                ? `${prog.finished}/${prog.items}`
                                : g.due
                                  ? dayLabel(g.due)
                                  : "Active"}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            </section>
          ) : (
            /* ── Simplified Single-Card Plan View ── */
            <div className={s.column}>
              {studio.activity && (studio.activity.running || studio.activity.error) && (
                <StreamingCard activity={studio.activity} studio={studio} />
              )}

              {studio.preview && (
                <PreviewBar preview={studio.preview} studio={studio} />
              )}

              {proposal && !studio.preview && (
                <CompactProposalBar
                  proposal={proposal}
                  studio={studio}
                />
              )}

              <CriticalSignals state={state} studio={studio} />

              {selectedGoal ? (
                <GoalCard
                  state={state}
                  studio={studio}
                  goal={selectedGoal}
                  blocks={blocks}
                  budgets={budgets}
                  tab={planTab}
                  onTabChange={setPlanTab}
                  onInspectBlock={setInspectedBlockId}
                  onStartBlock={startFocusForBlock}
                  onOpenDrawer={setDrawer}
                />
              ) : !running ? (
                <div className={s.card}>
                  <p className={s.muted}>No active plan selected.</p>
                  <div>
                    <button
                      type="button"
                      className={s.primary}
                      onClick={openComposer}
                    >
                      <Plus size={14} /> New plan
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* ── Drawers: Session Inspector, Settings, What-If, History ── */}
        {inspectedBlockId && (
          <SessionInspector
            state={state}
            studio={studio}
            blockId={inspectedBlockId}
            onClose={() => {
              setInspectedBlockId(null);
              studio.clearPreview();
            }}
            onStart={startFocusForBlock}
          />
        )}

        {drawer === "settings" && (
          <SettingsDrawer
            state={state}
            studio={studio}
            onClose={() => setDrawer(null)}
          />
        )}

        {drawer === "whatif" && (
          <WhatIfDrawer
            state={state}
            studio={studio}
            onClose={() => setDrawer(null)}
          />
        )}

        {drawer === "history" && (
          <HistoryDrawer
            state={state}
            studio={studio}
            onClose={() => setDrawer(null)}
          />
        )}
      </div>
    </div>
  );
}

/* ── Streaming Progress Card (Auto-clears once proposal arrives) ── */
function StreamingCard({
  activity,
  studio,
}: {
  activity: StudioActivity;
  studio: WebStudio;
}) {
  const last = activity.stages[activity.stages.length - 1];
  const seen = activity.stages.map((st) => st.stage);
  const reached = STAGE_RAIL.reduce(
    (n, step, i) => (seen.includes(step.stage) ? i : n),
    -1
  );
  const mapping = seen.includes("syllabus") || seen.includes("path");

  return (
    <section className={`${s.card} ${s.cardAccent}`} aria-live="polite">
      <div className={s.cardHead}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {activity.running ? (
            <span className={s.liveDot} aria-hidden="true" />
          ) : (
            <AlertCircle size={15} style={{ color: "var(--pl-bad)" }} />
          )}
          <strong>
            {activity.error ??
              (last?.stage === "check"
                ? "Finalizing your plan…"
                : last?.text ?? "Sylvie is planning…")}
          </strong>
        </div>
        {activity.running ? (
          <button type="button" className={s.ghost} onClick={studio.cancelRun}>
            <Square size={11} /> Stop
          </button>
        ) : (
          <button
            type="button"
            className={s.iconBtn}
            aria-label="Dismiss"
            onClick={studio.dismissActivity}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {mapping && (
        <ol className={s.rail} aria-label="Planning stages">
          {STAGE_RAIL.map((step, i) => {
            const stateAttr =
              i < reached ? "done" : i === reached ? "current" : "pending";
            return (
              <li key={step.stage} className={s.railStep} data-state={stateAttr}>
                <span className={s.railBar} />
                <span>{step.label}</span>
              </li>
            );
          })}
        </ol>
      )}

      {activity.units.length > 0 && (
        <div className={s.chipRow}>
          {activity.units.map((u) => (
            <span key={`${u.key}-${u.title}`} className={s.badge}>
              {u.title}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

/* ── Compact Proposal Bar (Zero Duplication, Zero Noise) ────── */
function CompactProposalBar({
  proposal,
  studio,
}: {
  proposal: StudioProposal;
  studio: WebStudio;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const shortages = proposal.result.shortages;
  const questions = proposal.model.questions ?? [];
  const busy = studio.busy !== null || studio.activity?.running === true;

  return (
    <section className={s.proposalBar} aria-label="Proposed plan">
      <div className={s.proposalTop}>
        <div className={s.proposalText}>
          <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Sparkles size={14} style={{ color: "var(--pl-accent-ink)" }} />
            {proposal.summary}
          </strong>
          <span className={s.muted}>
            {proposal.strategy
              ? `${proposal.strategy} · Accept to add goals & quests to your account.`
              : "Review your draft plan — accept to add goals & quests to your account."}
          </span>
        </div>
        <div className={s.proposalActions}>
          <AloftButton
            variant="emphasis"
            size="small"
            icon={<Check size={14} />}
            disabled={busy || !proposal.verification.pass}
            onClick={() => void studio.accept(proposal)}
          >
            {studio.busy?.startsWith("accept") ? "Adding…" : "Accept"}
          </AloftButton>
          <AloftButton
            variant="ghost"
            size="small"
            disabled={busy}
            onClick={() => void studio.discard(proposal)}
          >
            Reject
          </AloftButton>
        </div>
      </div>

      {shortages.length > 0 && (
        <p style={{ color: "var(--pl-bad)", fontSize: 12 }}>
          {formatMinutes(shortages[0].short)} short before{" "}
          {dayLabel(shortages[0].due)} — try adjusting daily pace or dates.
        </p>
      )}

      {questions.length > 0 && (
        <div style={{ display: "grid", gap: 8 }}>
          {questions.map((q) => (
            <div key={q.key} style={{ display: "grid", gap: 6 }}>
              <span style={{ fontWeight: 500, fontSize: 12.5 }}>{q.text}</span>
              {q.options.length > 0 ? (
                <div className={s.chipRow}>
                  {q.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className={s.chip}
                      disabled={busy}
                      onClick={() => void studio.answer(q.key, opt)}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              ) : (
                <div style={{ display: "grid", gap: 6 }}>
                  <textarea
                    rows={3}
                    placeholder={"Quadratics\nFunctions\nTrigonometry"}
                    value={answers[q.key] ?? ""}
                    onChange={(e) =>
                      setAnswers((old) => ({ ...old, [q.key]: e.target.value }))
                    }
                  />
                  <div>
                    <button
                      type="button"
                      className={s.primary}
                      disabled={(answers[q.key] ?? "").trim().length < 2 || busy}
                      onClick={() =>
                        void studio.answer(q.key, (answers[q.key] ?? "").trim())
                      }
                    >
                      Continue <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ── Local What-If / Move Preview Bar ───────────────────────── */
function PreviewBar({
  preview,
  studio,
}: {
  preview: StudioLocalPreview;
  studio: WebStudio;
}) {
  return (
    <section className={s.proposalBar}>
      <div className={s.proposalTop}>
        <div className={s.proposalText}>
          <strong>{preview.label}</strong>
          <span className={s.muted}>{preview.diff.summary}</span>
        </div>
        <div className={s.proposalActions}>
          {preview.kind === "whatif" && preview.whatIf && (
            <AloftButton
              variant="emphasis"
              size="small"
              icon={<Check size={14} />}
              disabled={!preview.pass || studio.busy !== null}
              onClick={() => void studio.keepWhatIf(preview.whatIf!)}
            >
              Keep
            </AloftButton>
          )}
          {preview.kind === "move" && preview.move && (
            <AloftButton
              variant="emphasis"
              size="small"
              icon={<Check size={14} />}
              disabled={!preview.pass || studio.busy !== null}
              onClick={() =>
                void studio.commitMove(
                  preview.move!.block,
                  preview.move!.date,
                  preview.move!.start
                )
              }
            >
              Move
            </AloftButton>
          )}
          <AloftButton
            variant="ghost"
            size="small"
            onClick={studio.clearPreview}
          >
            Cancel
          </AloftButton>
        </div>
      </div>
    </section>
  );
}

/* ── Actionable Signals Only (No Recovery/Burnout Clutter) ──── */
function CriticalSignals({
  state,
  studio,
}: {
  state: StudioState;
  studio: WebStudio;
}) {
  const actionable = state.signals
    .filter(
      (sig) =>
        sig.kind === "missed" ||
        (sig.kind === "deadline_risk" && sig.severity === 3)
    )
    .slice(0, 2);
  if (!actionable.length) return null;

  return (
    <>
      {actionable.map((sig, idx) => (
        <div key={`${sig.kind}-${idx}`} className={s.feedbackStrip}>
          <span>{sig.title}</span>
          <div className={s.chipRow}>
            {sig.actions.slice(0, 2).map((act) => (
              <button
                key={act.label}
                type="button"
                className={s.chip}
                onClick={() => {
                  if (act.kind === "whatif" && act.whatIf) {
                    studio.previewWhatIf(act.whatIf, act.label);
                  } else if (act.kind === "command" && act.command === "repair") {
                    void studio.open();
                  } else if (act.kind === "command" && act.command) {
                    void studio.command(act.command);
                  }
                }}
              >
                {act.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

/* ── Unified Goal Card ──────────────────────────────────────── */
function GoalCard({
  state,
  studio,
  goal,
  blocks,
  budgets,
  tab,
  onTabChange,
  onInspectBlock,
  onStartBlock,
  onOpenDrawer,
}: {
  state: StudioState;
  studio: WebStudio;
  goal: KGoal;
  blocks: Block[];
  budgets: WeekBudget[];
  tab: PlanTab;
  onTabChange: (t: PlanTab) => void;
  onInspectBlock: (blockId: string) => void;
  onStartBlock: (block: Block) => void;
  onOpenDrawer: (mode: DrawerMode) => void;
}) {
  const model = state.proposal?.model ?? state.model;
  const preset = presetOf(goal);
  const [unitOne, unitMany] = UNIT_WORD[preset];
  const progress = goalProgress(model, state.snapshot, goal.key);
  const left = daysLeft(goal, state.snapshot.today);
  const phases = useMemo(
    () => pathPhases(model, goal, blocks, state.snapshot.today),
    [model, goal, blocks, state.snapshot.today]
  );
  const agenda = useMemo(
    () => agendaForGoal(model, goal.key, blocks),
    [model, goal.key, blocks]
  );
  const coverage = useMemo(() => {
    const list = syllabusCoverage(goal, model, blocks);
    return new Map(list.map((c) => [c.key, c]));
  }, [goal, model, blocks]);

  const later = useMemo(() => {
    const own = new Map(
      model.items.filter((i) => i.goal === goal.key).map((i) => [i.key, i.title])
    );
    const weeks = new Map<string, string[]>();
    for (const b of budgets) {
      if (own.has(b.item)) {
        weeks.set(b.week, [...(weeks.get(b.week) ?? []), own.get(b.item)!]);
      }
    }
    return [...weeks.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [budgets, model.items, goal.key]);

  const nextBlock = useMemo(() => {
    const own = new Set(
      model.items.filter((i) => i.goal === goal.key).map((i) => i.key)
    );
    return blocks
      .filter(
        (b) =>
          own.has(b.item) &&
          (b.state === "committed" || b.state === "proposed") &&
          (b.date > state.snapshot.today ||
            (b.date === state.snapshot.today && b.end > state.snapshot.nowMinute))
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
  }, [
    blocks,
    model.items,
    goal.key,
    state.snapshot.today,
    state.snapshot.nowMinute,
  ]);

  const [pendingUnits, setPendingUnits] = useState<
    Record<string, { confidence?: Confidence | null; included?: boolean }>
  >({});
  const [newTopic, setNewTopic] = useState("");
  const busy = studio.busy !== null || studio.activity?.running === true;

  const syllabus = goal.syllabus ?? null;
  const activeTab: PlanTab = !syllabus && tab === "topics" ? "plan" : tab;

  const pendingChanges = useMemo(() => {
    if (!syllabus) return [];
    return Object.entries(pendingUnits).filter(([k, change]) => {
      const u = syllabus.units.find((x) => x.key === k);
      return (
        u &&
        ((change.confidence !== undefined && change.confidence !== u.confidence) ||
          (change.included !== undefined && change.included !== u.included))
      );
    });
  }, [pendingUnits, syllabus]);

  const applySyllabusChanges = (extra: { checked?: boolean } = {}) => {
    void studio
      .editSyllabus({
        goal: goal.key,
        units: pendingChanges.map(([key, change]) => ({ key, ...change })),
        ...extra,
      })
      .then((ok) => {
        if (ok) setPendingUnits({});
      });
  };

  const handleAddTopic = () => {
    const trimmed = newTopic.trim();
    if (trimmed.length < 2 || busy) return;
    void studio
      .editSyllabus({ goal: goal.key, add: [{ title: trimmed }] })
      .then((ok) => {
        if (ok) setNewTopic("");
      });
  };

  const goalItems = model.items.filter(
    (i) => i.goal === goal.key && i.status !== "dropped"
  );
  const paper = syllabus?.papers[0];

  const tabOptions = useMemo(
    () => [
      { value: "plan" as PlanTab, label: "Plan", icon: <Layers size={13} /> },
      ...(syllabus
        ? [
            {
              value: "topics" as PlanTab,
              label: `${unitMany} (${syllabus.units.filter((u) => u.included).length})`,
              icon: <ListTree size={13} />,
            },
          ]
        : []),
      {
        value: "schedule" as PlanTab,
        label: "Schedule",
        icon: <CalendarDays size={13} />,
      },
    ],
    [syllabus, unitMany]
  );

  return (
    <section className={s.card}>
      {/* Compact Header with Icon Tools */}
      <div className={s.cardHead}>
        <div className={s.heroTitleWrap}>
          <h2 className={s.heroTitle}>{goal.title}</h2>
          <div className={s.heroMeta}>
            <span>{PRESET_META[preset].label}</span>
            {goal.due && <span>· {dayLabel(goal.due)}</span>}
            {left != null && left > 0 && <span>· {left}d left</span>}
            {paper && (
              <span>
                · {paper.label} ({formatMinutes(paper.minutes)})
              </span>
            )}
          </div>
        </div>

        <div className={s.heroTools}>
          <Link
            href="/calendar"
            className={s.iconBtn}
            title="Open Calendar"
            aria-label="Open Calendar"
          >
            <Calendar size={15} />
          </Link>
          <Link
            href="/goals?tab=quests"
            className={s.iconBtn}
            title="Open Quests"
            aria-label="Open Quests"
          >
            <CheckSquare size={15} />
          </Link>
          <button
            type="button"
            className={s.iconBtn}
            title="What if…"
            aria-label="What if"
            onClick={() => onOpenDrawer("whatif")}
          >
            <SlidersHorizontal size={15} />
          </button>
          {state.history.length > 0 && (
            <button
              type="button"
              className={s.iconBtn}
              title="History & Undo"
              aria-label="History and undo"
              onClick={() => onOpenDrawer("history")}
            >
              <History size={15} />
            </button>
          )}
          <button
            type="button"
            className={`${s.iconBtn} ${s.iconBtnDanger}`}
            title="Drop plan"
            aria-label="Drop plan"
            disabled={busy}
            onClick={() => void studio.command(`drop ${goal.title}`)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* Aloft Progress Bar */}
      {progress.total > 0 && (
        <AloftProgressBar
          value={progress.done / progress.total}
          label={`${progress.finished}/${progress.items} sessions · ${formatMinutes(progress.total)}`}
        />
      )}

      {/* Quiet 1-line Sylvie Check */}
      {syllabus && <InlinePlanCheck state={state} studio={studio} goal={goal} />}

      {/* Next Up Focus Strip */}
      {nextBlock && (
        <div className={s.nextUpRow}>
          <button
            type="button"
            className={s.nextUp}
            onClick={() => onInspectBlock(nextBlock.id)}
          >
            <Play
              size={13}
              style={{ color: "var(--pl-accent-ink)", flex: "none" }}
            />
            <span className={s.nextUpTitle}>
              {model.items.find((i) => i.key === nextBlock.item)?.title ??
                "Next session"}
            </span>
            <span className={s.faint}>
              {relativeDay(nextBlock.date, state.snapshot.today)}{" "}
              {clockLabel(nextBlock.start)}
            </span>
          </button>
          <AloftButton
            variant="emphasis"
            size="small"
            icon={<Play size={12} />}
            onClick={() => onStartBlock(nextBlock)}
          >
            Start
          </AloftButton>
        </div>
      )}

      {!goalItems.length && (
        <div>
          <AloftButton
            variant="emphasis"
            size="small"
            icon={<Sparkles size={13} />}
            disabled={busy}
            onClick={() => void studio.addGoal({ goalKey: goal.key })}
          >
            Plan with Sylvie
          </AloftButton>
        </div>
      )}

      {/* Aloft Segmented Tabs */}
      {goalItems.length > 0 && (
        <>
          <AloftSegmented<PlanTab>
            label="Plan view"
            value={activeTab}
            options={tabOptions}
            onChange={onTabChange}
          />

          {/* Tab 1: Plan */}
          {activeTab === "plan" && (
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
              {syllabus && phases.length > 0 ? (
                <>
                  <div className={s.phaseList}>
                    {[
                      ...phases.map((p, idx) => ({
                        key: p.key,
                        n: idx + 1,
                        title: p.title,
                        when:
                          p.from && p.to
                            ? p.from === p.to
                              ? dayLabel(p.from)
                              : `${dayLabel(p.from)} – ${dayLabel(p.to)}`
                            : "",
                        sessions: p.sessions,
                        exam: false,
                      })),
                      ...(goal.due && preset !== "skill" && preset !== "reading"
                        ? [
                            {
                              key: "due-day",
                              n: phases.length + 1,
                              title:
                                preset === "exam" || goal.type === "exam"
                                  ? "Exam day"
                                  : "Deadline",
                              when: dayLabel(goal.due),
                              sessions: 0,
                              exam: true,
                            },
                          ]
                        : []),
                    ].map((row, idx, arr) => (
                      <div key={row.key} className={s.phaseRow}>
                        <div className={s.phaseTrack}>
                          <span className={s.phaseNum} data-exam={row.exam}>
                            {row.n}
                          </span>
                          {idx < arr.length - 1 && (
                            <span className={s.phaseLine} />
                          )}
                        </div>
                        <div className={s.phaseBody}>
                          <strong>{row.title}</strong>
                          <span className={s.faint}>{row.when}</span>
                        </div>
                        {row.sessions > 0 && (
                          <span className={s.badge}>{row.sessions}</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <p className={s.faint}>
                    {syllabus.name}
                    {syllabus.sources && syllabus.sources.length > 0
                      ? ` · ${syllabus.sources.map((src) => hostOfUrl(src.url)).join(", ")}`
                      : ""}
                  </p>
                </>
              ) : (
                <div className={s.dayGroup}>
                  {goalItems.map((item) => {
                    const block = blocks.find(
                      (b) =>
                        b.item === item.key &&
                        (b.state === "committed" || b.state === "proposed")
                    );
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={s.sessionRow}
                        data-done={item.status === "done"}
                        onClick={() => {
                          if (block) onInspectBlock(block.id);
                        }}
                      >
                        <span className={s.sessionTitle}>{item.title}</span>
                        <span className={s.sessionMeta}>
                          {estimateText(item, state.snapshot)}
                          {block ? ` · ${dayLabel(block.date)}` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Topics */}
          {activeTab === "topics" && syllabus && (
            <div className={s.topicList}>
              <span className={s.faint}>
                {SYLLABUS_SOURCE_LABEL[syllabus.source]}
              </span>

              {syllabus.units.map((unit) => {
                const change = pendingUnits[unit.key] ?? {};
                const included = change.included ?? unit.included;
                const confidence =
                  change.confidence !== undefined
                    ? change.confidence
                    : unit.confidence;
                const cov = coverage.get(unit.key);
                return (
                  <details key={unit.key} className={s.topicItem}>
                    <summary className={s.topicSummary}>
                      <span
                        className={s.topicTitle}
                        style={
                          !included
                            ? { textDecoration: "line-through", opacity: 0.55 }
                            : undefined
                        }
                      >
                        {unit.title}
                      </span>
                      {confidence && included && (
                        <span
                          className={s.badge}
                          data-tone={
                            confidence === "weak"
                              ? "warn"
                              : confidence === "strong"
                                ? "good"
                                : undefined
                          }
                        >
                          {CONFIDENCE_LABELS[confidence]}
                        </span>
                      )}
                      <span className={s.faint}>
                        {!included
                          ? "Skipped"
                          : cov
                            ? COVERAGE_LABELS[cov.status]
                            : "Scheduled"}
                      </span>
                    </summary>
                    <div className={s.topicBody}>
                      {unit.points.length > 0 && (
                        <ul className={s.pointList}>
                          {unit.points.map((pt, i) => (
                            <li key={i}>{pt}</li>
                          ))}
                        </ul>
                      )}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: 10,
                        }}
                      >
                        <AloftSegmented<Confidence>
                          label={`Confidence for ${unit.title}`}
                          value={confidence ?? "okay"}
                          options={[
                            { value: "weak", label: "Weak" },
                            { value: "okay", label: "Okay" },
                            { value: "strong", label: "Strong" },
                          ]}
                          onChange={(c) => {
                            if (!included || busy) return;
                            setPendingUnits((old) => ({
                              ...old,
                              [unit.key]: { ...change, confidence: c },
                            }));
                          }}
                        />
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <span className={s.muted}>Include</span>
                          <AloftToggle
                            label={`Include ${unit.title}`}
                            value={included}
                            onChange={(val) =>
                              setPendingUnits((old) => ({
                                ...old,
                                [unit.key]: { ...change, included: val },
                              }))
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </details>
                );
              })}

              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <input
                  aria-label={`Add a ${unitOne}`}
                  placeholder={`Add a ${unitOne}…`}
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTopic();
                    }
                  }}
                />
                <AloftButton
                  size="small"
                  icon={<Plus size={14} />}
                  disabled={newTopic.trim().length < 2 || busy}
                  onClick={handleAddTopic}
                >
                  Add
                </AloftButton>
              </div>

              {pendingChanges.length > 0 && (
                <div className={s.chipRow}>
                  <AloftButton
                    variant="emphasis"
                    size="small"
                    icon={<RefreshCw size={13} />}
                    disabled={busy}
                    onClick={() => applySyllabusChanges()}
                  >
                    Rebuild ({pendingChanges.length})
                  </AloftButton>
                  <AloftButton
                    variant="ghost"
                    size="small"
                    disabled={busy}
                    onClick={() => setPendingUnits({})}
                  >
                    Reset
                  </AloftButton>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Schedule (Strictly Width-Constrained!) */}
          {activeTab === "schedule" && (
            <div className={s.scheduleList}>
              {agenda.length === 0 && later.length === 0 ? (
                <p className={s.muted}>No sessions scheduled yet.</p>
              ) : (
                <>
                  {agenda.map((day) => (
                    <div key={day.date} className={s.dayGroup}>
                      <div
                        className={s.dayHeading}
                        data-today={day.date === state.snapshot.today}
                      >
                        {dayLabel(day.date)}
                        {day.date === state.snapshot.today ? " · Today" : ""}
                      </div>
                      {day.blocks.map((block) => {
                        const item = model.items.find(
                          (i) => i.key === block.item
                        );
                        return (
                          <button
                            key={block.id}
                            type="button"
                            className={s.sessionRow}
                            data-done={block.state === "done"}
                            onClick={() => onInspectBlock(block.id)}
                          >
                            <span className={s.sessionTime}>
                              {state.settings.dayOnly
                                ? "Day"
                                : clockLabel(block.start)}
                            </span>
                            <span className={s.sessionTitle}>
                              {item?.title ?? "Study session"}
                            </span>
                            <span className={s.sessionMeta}>
                              {formatMinutes(blockMinutes(block))}
                            </span>
                            {block.pinned && (
                              <Pin size={12} className={s.faint} />
                            )}
                            {block.state === "done" && (
                              <Check
                                size={13}
                                style={{ color: "var(--pl-good)", flex: "none" }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}

                  {later.length > 0 && (
                    <div className={s.dayGroup}>
                      <div className={s.dayHeading}>Later weeks</div>
                      {later.map(([week, titles]) => {
                        const uniq = [...new Set(titles)];
                        return (
                          <div
                            key={week}
                            className={s.sessionRow}
                            style={{ cursor: "default" }}
                          >
                            <span className={s.sessionTime}>
                              {dayLabel(week).slice(4)}
                            </span>
                            <span className={s.sessionTitle}>
                              {uniq.slice(0, 3).join(" · ")}
                              {uniq.length > 3 ? ` +${uniq.length - 3}` : ""}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/* ── Quiet 1-Line Feedback Strip ────────────────────────────── */
function InlinePlanCheck({
  state,
  studio,
  goal,
}: {
  state: StudioState;
  studio: WebStudio;
  goal: KGoal;
}) {
  const [off, setOff] = useState(false);
  const [note, setNote] = useState("");
  const [closedRound, setClosedRound] = useState<number | null>(null);
  const round = goal.review?.round ?? 0;
  const answered = state.feedback?.[goal.key];
  const running = studio.activity?.running === true;

  if ((answered && answered.round >= round) || closedRound === round || running) {
    return null;
  }

  const sendVerdict = (verdict: "accurate" | "dismissed") => {
    setClosedRound(round);
    setOff(false);
    void studio.feedback(goal.key, verdict);
  };

  if (off) {
    return (
      <div className={s.feedbackStrip} style={{ flexDirection: "column", alignItems: "stretch" }}>
        <textarea
          rows={2}
          placeholder="Tell Sylvie what's off… (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className={s.chipRow}>
          <AloftButton
            variant="emphasis"
            size="small"
            icon={<RefreshCw size={13} />}
            disabled={studio.busy !== null}
            onClick={() => {
              setClosedRound(round);
              void studio.recheck(goal.key, note.trim() || null);
              setOff(false);
              setNote("");
            }}
          >
            Re-check
          </AloftButton>
          <AloftButton
            variant="ghost"
            size="small"
            onClick={() => setOff(false)}
          >
            Cancel
          </AloftButton>
        </div>
      </div>
    );
  }

  return (
    <div className={s.feedbackStrip}>
      <span>{round ? "Does this updated plan look right?" : "Looks right?"}</span>
      <div className={s.chipRow}>
        <button
          type="button"
          className={s.iconBtn}
          title="Looks good"
          aria-label="Looks good"
          onClick={() => sendVerdict("accurate")}
        >
          <Check size={14} />
        </button>
        <button
          type="button"
          className={s.iconBtn}
          title="Ask Sylvie to re-check"
          aria-label="Something is off"
          onClick={() => setOff(true)}
        >
          <Pencil size={13} />
        </button>
        <button
          type="button"
          className={s.iconBtn}
          title="Dismiss"
          aria-label="Dismiss check"
          onClick={() => sendVerdict("dismissed")}
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
}

/* ── Session Inspector Drawer ───────────────────────────────── */
function SessionInspector({
  state,
  studio,
  blockId,
  onClose,
  onStart,
}: {
  state: StudioState;
  studio: WebStudio;
  blockId: string;
  onClose: () => void;
  onStart: (block: Block) => void;
}) {
  const shown = studio.view?.blocks ?? state.plan.blocks;
  const block =
    shown.find((b) => b.id === blockId) ??
    state.blocks.find((b) => b.id === blockId) ??
    null;
  const [moving, setMoving] = useState<{ date: string; start: number } | null>(
    null
  );
  const [phrase, setPhrase] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);

  if (!block) return null;

  const model = state.proposal?.model ?? state.model;
  const item =
    model.items.find((i) => i.key === block.item) ??
    state.model.items.find((i) => i.key === block.item);
  const goal = item?.goal ? model.goals.find((g) => g.key === item.goal) : null;
  const reasons = (state.proposal?.result.reasons[block.id] ??
    state.plan.reasons[block.id] ??
    []) as Reason[];
  const committed = state.blocks.some(
    (b) => b.id === block.id && b.state === "committed"
  );
  const future =
    block.date > state.snapshot.today ||
    (block.date === state.snapshot.today && block.end > state.snapshot.nowMinute);
  const length = blockMinutes(block);

  const previewAt = (date: string, start: number) => {
    setMoving({ date, start });
    studio.previewMove(block.id, date, start);
  };

  return (
    <div
      className={s.overlay}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={s.drawer}
        role="dialog"
        aria-modal="true"
        aria-label="Session details"
      >
        <div className={s.drawerHead}>
          <div style={{ display: "grid", gap: 2, minWidth: 0 }}>
            <h3 style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
              {item?.title ?? "Study session"}
            </h3>
            <span className={s.muted}>
              {dayLabel(block.date)} · {clockLabel(block.start)}–
              {clockLabel(block.end)} · {formatMinutes(length)}
            </span>
          </div>
          <AloftIconButton
            label="Close session details"
            icon={<X size={15} />}
            onClick={onClose}
          />
        </div>

        <div className={s.drawerBody}>
          <div className={s.chipRow}>
            {goal && <span className={s.badge}>{goal.title}</span>}
            {item && <span className={s.badge}>{sessionLabel(item)}</span>}
            {block.pinned && (
              <span className={s.badge} data-tone="accent">
                Pinned
              </span>
            )}
          </div>

          {item?.details && (
            <div style={{ display: "grid", gap: 8 }}>
              <strong>{item.details.aim}</strong>
              {item.details.points.length > 0 && (
                <ul className={s.pointList}>
                  {item.details.points.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              )}
              {item.details.how && <p className={s.muted}>{item.details.how}</p>}
            </div>
          )}

          {reasons.length > 0 && (
            <AloftField label="Why it's here">
              <div style={{ display: "grid", gap: 4 }}>
                {reasons.map((r, i) => (
                  <p key={i} className={s.muted}>
                    {r.text}
                  </p>
                ))}
                {phrase && <p className={s.muted}>{phrase}</p>}
                {state.readiness.ai && !phrase && (
                  <div>
                    <AloftButton
                      variant="ghost"
                      size="small"
                      disabled={explaining}
                      onClick={() => {
                        setExplaining(true);
                        void studio
                          .explainSentence(block.id)
                          .then((txt) => setPhrase(txt))
                          .finally(() => setExplaining(false));
                      }}
                    >
                      {explaining ? "Asking Sylvie…" : "Ask Sylvie why"}
                    </AloftButton>
                  </div>
                )}
              </div>
            </AloftField>
          )}

          {moving && (
            <AloftField label="Move session">
              <CustomDatePicker
                compact
                value={moving.date}
                minDate={state.snapshot.today}
                onChange={(d) => {
                  if (d) previewAt(d, moving.start);
                }}
              />
              <div className={s.chipRow}>
                <AloftButton
                  size="small"
                  onClick={() =>
                    previewAt(moving.date, Math.max(0, moving.start - 15))
                  }
                >
                  −15m
                </AloftButton>
                <span className={s.muted}>
                  {clockLabel(moving.start)}–{clockLabel(moving.start + length)}
                </span>
                <AloftButton
                  size="small"
                  onClick={() =>
                    previewAt(
                      moving.date,
                      Math.min(1440 - length, moving.start + 15)
                    )
                  }
                >
                  +15m
                </AloftButton>
              </div>
              <div className={s.chipRow}>
                <AloftButton
                  variant="emphasis"
                  size="small"
                  icon={<Check size={13} />}
                  disabled={studio.busy !== null || studio.preview?.pass === false}
                  onClick={() =>
                    void studio
                      .commitMove(block.id, moving.date, moving.start)
                      .then((ok) => {
                        if (ok) setMoving(null);
                      })
                  }
                >
                  Move here
                </AloftButton>
                <AloftButton
                  variant="ghost"
                  size="small"
                  onClick={() => {
                    setMoving(null);
                    studio.clearPreview();
                  }}
                >
                  Cancel
                </AloftButton>
              </div>
            </AloftField>
          )}
        </div>

        <div className={s.drawerFoot}>
          {future && block.state !== "skipped" && (
            <AloftButton
              variant="emphasis"
              size="small"
              icon={<Play size={13} />}
              onClick={() => onStart(block)}
            >
              Start
            </AloftButton>
          )}
          {committed && future && !moving && (
            <AloftButton
              size="small"
              onClick={() => setMoving({ date: block.date, start: block.start })}
            >
              Move
            </AloftButton>
          )}
          {committed && future && (
            <AloftButton
              variant="ghost"
              size="small"
              disabled={studio.busy !== null}
              onClick={() =>
                void studio.direct(
                  [{ kind: block.pinned ? "unpin" : "pin", block: block.id }],
                  `${block.pinned ? "unpin" : "pin"}:${block.id}`
                )
              }
            >
              {block.pinned ? "Unpin" : "Pin"}
            </AloftButton>
          )}
          {committed && future && (
            <AloftButton
              variant="ghost"
              size="small"
              disabled={studio.busy !== null}
              onClick={() =>
                void studio
                  .direct([{ kind: "skip", block: block.id }], `skip:${block.id}`)
                  .then((ok) => {
                    if (ok) onClose();
                  })
              }
            >
              Skip
            </AloftButton>
          )}
          {(block.state === "skipped" || block.state === "missed") && (
            <AloftButton
              size="small"
              disabled={studio.busy !== null}
              onClick={() =>
                void studio.direct(
                  [{ kind: "restore", block: block.id }],
                  `restore:${block.id}`
                )
              }
            >
              Restore
            </AloftButton>
          )}
        </div>
      </aside>
    </div>
  );
}

/* ── Aloft Planning Settings Drawer ─────────────────────────── */
const AUTONOMY_OPTIONS: { value: Autonomy; label: string; detail: string }[] = [
  { value: "ASK", label: "Ask me", detail: "Wait for confirmation on every shift." },
  { value: "SMART", label: "Smart", detail: "Apply small shifts automatically." },
  { value: "AUTOPILOT", label: "Autopilot", detail: "Apply safe repairs automatically." },
];

const START_HOUR_OPTIONS: AloftSelectOption<string>[] = Array.from(
  { length: 8 },
  (_, i) => {
    const h = i + 5;
    return { value: String(h), label: `${String(h).padStart(2, "0")}:00` };
  }
);

const END_HOUR_OPTIONS: AloftSelectOption<string>[] = Array.from(
  { length: 8 },
  (_, i) => {
    const h = i + 16;
    return { value: String(h), label: `${String(h).padStart(2, "0")}:00` };
  }
);

function SettingsDrawer({
  state,
  studio,
  onClose,
}: {
  state: StudioState;
  studio: WebStudio;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<StudioSettings>(state.settings);

  return (
    <div
      className={s.overlay}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={s.drawer}
        role="dialog"
        aria-modal="true"
        aria-label="Planning settings"
      >
        <div className={s.drawerHead}>
          <div className={s.drawerTitle}>
            <SlidersHorizontal size={15} />
            <h3>Planning settings</h3>
          </div>
          <AloftIconButton
            label="Close settings"
            icon={<X size={15} />}
            onClick={onClose}
          />
        </div>

        <div className={s.drawerBody}>
          <AloftField
            label="Autonomy"
            note={
              AUTONOMY_OPTIONS.find((o) => o.value === draft.autonomy)?.detail
            }
          >
            <AloftSegmented<Autonomy>
              label="Autonomy"
              value={draft.autonomy}
              options={AUTONOMY_OPTIONS.map(({ value, label }) => ({
                value,
                label,
              }))}
              onChange={(autonomy) => setDraft({ ...draft, autonomy })}
            />
          </AloftField>

          <AloftField label="Study hours">
            <div className={s.pair}>
              <AloftSelect
                variant="field"
                label="Study day starts"
                icon={<Clock size={13} />}
                value={String(Math.round(draft.dayStart / 60))}
                options={START_HOUR_OPTIONS}
                onChange={(h) =>
                  setDraft({ ...draft, dayStart: Number(h) * 60 })
                }
              />
              <AloftSelect
                variant="field"
                align="right"
                label="Study day ends"
                icon={<Clock size={13} />}
                value={String(Math.round(draft.dayEnd / 60))}
                options={END_HOUR_OPTIONS}
                onChange={(h) => setDraft({ ...draft, dayEnd: Number(h) * 60 })}
              />
            </div>
          </AloftField>

          <AloftSlider
            label="Most study a day"
            value={draft.dailyCap}
            min={60}
            max={600}
            step={15}
            format={formatMinutes}
            onCommit={(dailyCap) => setDraft({ ...draft, dailyCap })}
          />

          <AloftSlider
            label="Break between sessions"
            value={draft.breakMinutes}
            min={0}
            max={30}
            step={5}
            format={(v) => `${v} min`}
            onCommit={(breakMinutes) => setDraft({ ...draft, breakMinutes })}
          />

          <div className={s.comfortRow}>
            <div className={s.comfortLabel}>
              <Calendar size={15} className={s.muted} />
              <div>
                <strong>Days only</strong>
                <small>Hide specific clock times</small>
              </div>
            </div>
            <AloftToggle
              label="Days only"
              value={draft.dayOnly}
              onChange={(dayOnly) => setDraft({ ...draft, dayOnly })}
            />
          </div>
        </div>

        <div className={s.drawerFoot}>
          <AloftButton variant="ghost" size="small" onClick={onClose}>
            Cancel
          </AloftButton>
          <AloftButton
            variant="emphasis"
            size="small"
            disabled={studio.busy !== null}
            onClick={() =>
              void studio
                .saveSettings({
                  autonomy: draft.autonomy,
                  dayStart: draft.dayStart,
                  dayEnd: draft.dayEnd,
                  dailyCap: draft.dailyCap,
                  breakMinutes: draft.breakMinutes,
                  dayOnly: draft.dayOnly,
                })
                .then(onClose)
            }
          >
            {studio.busy === "settings" ? "Saving…" : "Save"}
          </AloftButton>
        </div>
      </aside>
    </div>
  );
}

/* ── What-If Drawer (Aloft Slider + Toggle) ─────────────────── */
function WhatIfDrawer({
  state,
  studio,
  onClose,
}: {
  state: StudioState;
  studio: WebStudio;
  onClose: () => void;
}) {
  const [cap, setCap] = useState(state.settings.dailyCap);
  const [earlier, setEarlier] = useState(false);

  const runPreview = (nextCap: number, nextEarlier: boolean) => {
    const whatIf: WhatIf = {
      ...(nextCap !== state.settings.dailyCap ? { weekdayCap: nextCap } : {}),
      ...(nextEarlier ? { startEarlier: 3 } : {}),
    };
    if (!Object.keys(whatIf).length) {
      studio.clearPreview();
      return;
    }
    studio.previewWhatIf(
      whatIf,
      [
        nextCap !== state.settings.dailyCap
          ? `Weekdays up to ${formatMinutes(nextCap)}`
          : null,
        nextEarlier ? "Start revision earlier" : null,
      ]
        .filter(Boolean)
        .join(" · ")
    );
  };

  return (
    <div
      className={s.overlay}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={s.drawer}
        role="dialog"
        aria-modal="true"
        aria-label="What if"
      >
        <div className={s.drawerHead}>
          <div className={s.drawerTitle}>
            <SlidersHorizontal size={15} />
            <h3>What if…</h3>
          </div>
          <AloftIconButton
            label="Close"
            icon={<X size={15} />}
            onClick={onClose}
          />
        </div>
        <div className={s.drawerBody}>
          <AloftSlider
            label="Weekday study limit"
            value={cap}
            min={30}
            max={480}
            step={15}
            format={formatMinutes}
            onCommit={(v) => {
              setCap(v);
              runPreview(v, earlier);
            }}
          />
          <div className={s.comfortRow}>
            <div className={s.comfortLabel}>
              <Clock size={15} className={s.muted} />
              <div>
                <strong>Start earlier</strong>
                <small>Begin revision ahead of schedule</small>
              </div>
            </div>
            <AloftToggle
              label="Start revision earlier"
              value={earlier}
              onChange={(on) => {
                setEarlier(on);
                runPreview(cap, on);
              }}
            />
          </div>
          <p className={s.faint}>
            Previews run instantly on your device. Nothing saves until you tap Keep.
          </p>
        </div>
        <div className={s.drawerFoot}>
          <AloftButton variant="emphasis" size="small" onClick={onClose}>
            Done
          </AloftButton>
        </div>
      </aside>
    </div>
  );
}

/* ── History Drawer ─────────────────────────────────────────── */
function HistoryDrawer({
  state,
  studio,
  onClose,
}: {
  state: StudioState;
  studio: WebStudio;
  onClose: () => void;
}) {
  return (
    <div
      className={s.overlay}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={s.drawer}
        role="dialog"
        aria-modal="true"
        aria-label="Plan history"
      >
        <div className={s.drawerHead}>
          <div className={s.drawerTitle}>
            <History size={15} />
            <h3>History</h3>
          </div>
          <AloftIconButton
            label="Close"
            icon={<X size={15} />}
            onClick={onClose}
          />
        </div>
        <div className={s.drawerBody}>
          {state.history.slice(0, 10).map((h, i) => (
            <div key={h.id} className={s.comfortRow}>
              <div style={{ display: "grid", gap: 2, minWidth: 0 }}>
                <strong style={{ fontSize: 12.5, fontWeight: 500 }}>
                  {h.summary || "Plan updated"}
                </strong>
                <span className={s.faint}>
                  {h.source === "REPAIR"
                    ? "Repair"
                    : h.source === "UNDO"
                      ? "Undo"
                      : h.source === "MODEL"
                        ? "Sylvie"
                        : "You"}
                </span>
              </div>
              {i === 0 && (
                <AloftButton
                  variant="ghost"
                  size="small"
                  icon={<RotateCcw size={13} />}
                  disabled={studio.busy !== null}
                  onClick={() => void studio.undo().then(onClose)}
                >
                  Undo
                </AloftButton>
              )}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
