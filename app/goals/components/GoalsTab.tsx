"use client";

import { useCallback, useState, useEffect, useMemo, useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;
import { useAuth } from "../../components/AuthProvider";
import { apiFetch } from "@/lib/api-transport";
import { motion, AnimatePresence } from "framer-motion";
import { backdropVariants, bottomSheetVariants } from "@/lib/motion";
import MarkdownRenderer from "../../components/LazyMarkdownRenderer";
import CustomDatePicker from "../../components/CustomDatePicker";
import * as clientCache from "@/lib/client-data-cache";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { ListSkeleton } from "@/app/components/ui/DeferredLoading";
import { VirtualList } from "@/app/components/ui/VirtualList";
import {
  GOAL_COLOR_TOKENS,
  GOAL_COLOR_PALETTE,
  resolveGoalColor,
  formatGoalDeadline,
  formatTargetDateLabel,
  targetDateToWeeks,
  daysUntil,
  type GoalColorToken,
} from "@/lib/goal-theme";
import {
  Calendar,
  CalendarClock,
  Pencil,
  Trash2,
  Check,
  Plus,
  AlertCircle,
  X,
} from "lucide-react";
import {
  ObjectiveTargetIcon,
  QuestEmblemIcon,
  StreakFlameIcon,
} from "@/app/components/icons";
import { useSuperSimple } from "@/app/components/super-simple";
import styles from "../Goals.module.css";

interface Quest {
  id: number;
  title: string;
  status: string;
  xpReward: number;
  requiredMinutes: number;
}

interface Goal {
  id: number;
  title: string;
  description: string;
  targetWeeks: number;
  targetDate: string | null;
  effortLevel: string;
  status: string;
  color: string;
  quests: Quest[];
}

interface GoalsTabProps {
  onOpenNewGoalModal?: () => void;
}

export function GoalsTab() {
  const { user } = useAuth();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedGoalIds, setSelectedGoalIds] = useState<number[]>([]);
  const [isSelectMode, setIsSelectMode] = useState(false);

  // Editing state for goals
  const [editingGoalId, setEditingGoalId] = useState<number | null>(null);
  const [editGoalTitle, setEditGoalTitle] = useState("");
  const [editGoalDescription, setEditGoalDescription] = useState("");
  const [editGoalColor, setEditGoalColor] = useState<GoalColorToken>("EMERALD");

  // New goal form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetWeeks, setTargetWeeks] = useState(4);
  const [effortLevel, setEffortLevel] = useState("NORMAL");
  const [goalColor, setGoalColor] = useState<GoalColorToken>("EMERALD");
  
  // Edit deadline state
  const [editingDeadlineId, setEditingDeadlineId] = useState<number | null>(null);
  const [newDeadline, setNewDeadline] = useState("");

  const [isNewGoalPanelOpen, setIsNewGoalPanelOpen] = useState(false);
  const { simple } = useSuperSimple();

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    getClientHydrated,
    getServerHydrated
  );

  const userTimezone = user?.timezone || "UTC";

  // User-local "today" for date inputs (computed post-hydration to avoid SSR mismatch)
  const todayStr = useMemo(() => {
    if (!isHydrated) return "";
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: userTimezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    } catch {
      return new Date().toISOString().split("T")[0];
    }
  }, [isHydrated, userTimezone]);

  /** Target date derived from the timeline slider (today + N weeks). */
  const sliderTargetDate = useMemo(() => {
    if (!todayStr) return "";
    const d = new Date(todayStr + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + targetWeeks * 7);
    return d.toISOString().split("T")[0];
  }, [todayStr, targetWeeks]);

  const invalidateGoalRelatedKeys = () => {
    if (
      Object.prototype.hasOwnProperty.call(clientCache, "invalidateClientKeys") &&
      typeof clientCache.invalidateClientKeys === "function"
    ) {
      clientCache.invalidateClientKeys([
        "/api/goals",
        "/api/quests",
        "/api/quests?all=true",
        "/api/dashboard/bootstrap",
        ...(user?.id ? [`dashboard_bootstrap:${user.id}`] : []),
      ]);
    }
  };

  const userId = user?.id;
  const fetchGoals = useCallback((forceFresh = false) => {
    if (!userId) return;
    // Stale-while-revalidate: repeat visits to /goals paint instantly.
    clientCache
      .fetchCachedJSON<Goal[]>(
        "/api/goals",
        {},
        {
          ttlMs: 15_000,
          staleMs: 120_000,
          forceFresh,
          onUpdate: (fresh) => {
            setGoals(Array.isArray(fresh) ? fresh : []);
            setIsLoading(false);
          },
        }
      )
      .then((data) => {
        setGoals(Array.isArray(data) ? data : []);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setIsLoading(false);
      });
  }, [userId]);

  const deferred = useDeferredLoading(isLoading, {
    stickyReady: true,
    resetKey: userId ?? "guest",
  });

  useEffect(() => {
    fetchGoals();
  }, [fetchGoals]);

  if (!deferred.showContent) {
    if (!deferred.showSkeleton) {
      return <div className="min-h-[380px] w-full" aria-busy="true" />;
    }
    return (
      <ListSkeleton
        rows={4}
        showHeader
        minHeight={380}
        slow={deferred.slow}
        onRetry={() => fetchGoals(true)}
        label="Loading Objectives..."
      />
    );
  }

  const handleDeleteGoal = async (id: number) => {
    if (!confirm("Are you sure you want to abandon this objective? All associated quests will be deleted.")) return;
    try {
      const res = await apiFetch(`/api/goals/${id}`, { method: "DELETE" });
      if (!res.ok) return;
      setGoals(goals.filter(g => g.id !== id));
      setSelectedGoalIds(prev => prev.filter(selectedId => selectedId !== id));
      invalidateGoalRelatedKeys();
    } catch (err) {
      console.error(err);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedGoalIds.length === 0) return;
    if (!confirm(`Are you sure you want to abandon ${selectedGoalIds.length} objectives? All associated quests will be deleted.`)) return;
    try {
      const res = await apiFetch(`/api/goals`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedGoalIds })
      });
      if (!res.ok) return;
      setGoals(goals.filter(g => !selectedGoalIds.includes(g.id)));
      setSelectedGoalIds([]);
      setIsSelectMode(false);
      invalidateGoalRelatedKeys();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveGoal = async (id: number) => {
    try {
      const res = await apiFetch(`/api/goals/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editGoalTitle,
          description: editGoalDescription,
          color: editGoalColor,
        })
      });
      if (!res.ok) return;
      setEditingGoalId(null);
      invalidateGoalRelatedKeys();
      fetchGoals(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveDeadline = async (id: number) => {
    if (!newDeadline) return;
    try {
      const derivedWeeks = targetDateToWeeks(newDeadline);
      const res = await apiFetch(`/api/goals/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetDate: newDeadline, targetWeeks: derivedWeeks })
      });
      if (!res.ok) return;
      setEditingDeadlineId(null);
      setNewDeadline("");
      invalidateGoalRelatedKeys();
      fetchGoals(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          targetWeeks,
          targetDate: sliderTargetDate,
          effortLevel,
          color: goalColor,
        }),
      });
      if (res.ok) {
        setTitle("");
        setDescription("");
        setTargetWeeks(4);
        setEffortLevel("NORMAL");
        setGoalColor("EMERALD");
        setIsNewGoalPanelOpen(false);
        invalidateGoalRelatedKeys();
        fetchGoals(true);
      }
    } catch (err) {
      console.error("Failed to create goal", err);
    }
  };

  return (
    <div className="w-full">
      {/* ─── Action Header ──────────────────────────── */}
      <div className="mb-3.5 md:mb-6 flex flex-wrap justify-between items-center gap-2 md:gap-3">
        <div>
          <h1 className={styles.title}>
            <ObjectiveTargetIcon size={24} className="w-5 h-5 md:w-6 md:h-6 text-accent-primary shrink-0" />
            <span>Objectives</span>
          </h1>
        </div>
        <div className="flex items-center gap-2 md:gap-2.5">
          {isSelectMode ? (
            <>
              <button 
                onClick={() => { setIsSelectMode(false); setSelectedGoalIds([]); }}
                className={styles.ghostBtn}
              >
                Done
              </button>
              {selectedGoalIds.length > 0 && (
                <button 
                  onClick={handleBulkDelete}
                  className="py-1.5 px-3 md:py-2 md:px-4 bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 hover:border-red-500/60 rounded-xl text-red-400 text-[11px] md:text-sm font-bold font-sans tracking-wide uppercase transition-all shadow-[0_0_12px_rgba(239,68,68,0.2)] cursor-pointer whitespace-nowrap"
                >
                  DELETE SELECTED ({selectedGoalIds.length})
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2 md:gap-3">
              <button 
                onClick={() => setIsNewGoalPanelOpen(true)}
                className={styles.btnPrimaryAction}
              >
                <Plus size={15} strokeWidth={2.5} />
                <span>{simple ? "New" : "NEW OBJECTIVE"}</span>
              </button>
              {goals.length > 0 && !simple && (
                <button 
                  onClick={() => setIsSelectMode(true)}
                  className={styles.ghostBtn}
                >
                  Select
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ─── Goals List ─────────────────────────────── */}
      <div className="flex flex-col gap-2.5 md:gap-4">
        {goals.length === 0 ? (
          <div className={styles.emptyStateCard}>
            <div className={styles.emptyIconBox}>
              <ObjectiveTargetIcon size={26} />
            </div>
            <h3 className={styles.emptyTitle}>{simple ? "No goals yet" : "No Active Objectives"}</h3>
            <p className={styles.emptySubtitle} data-simple-text="secondary">
              Set one above to align your daily focus, generate quests, and level up your mastery.
            </p>
            <button
              type="button"
              onClick={() => setIsNewGoalPanelOpen(true)}
              className={styles.btnPrimaryAction}
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>{simple ? "New" : "Create First Objective"}</span>
            </button>
          </div>
        ) : (() => {
          const renderGoalCardBody = (goal: Goal) => {
            const goalTheme = resolveGoalColor(goal.color);
            const isOverdue = goal.targetDate ? daysUntil(goal.targetDate) < 0 : false;
            const completedQuests = goal.quests.filter(q => q.status === "COMPLETED").length;
            const totalQuests = goal.quests.length;
            return (
              <>
                  {/* Signature Specular Top Highlight Line */}
                  <div
                    data-simple-decor
                    className={styles.topHighlight}
                    style={{
                      background: `linear-gradient(90deg, transparent, ${goalTheme.base}, transparent)`,
                    }}
                  />

                  {/* Left Ambient Theme Indicator Strip */}
                  <div
                    data-simple-decor
                    className="absolute left-0 top-2.5 bottom-2.5 md:top-3 md:bottom-3 w-1 rounded-r-full transition-all duration-300"
                    style={{
                      backgroundColor: goal.status === "ACTIVE" ? goalTheme.base : "var(--subtle-line)",
                      boxShadow: goal.status === "ACTIVE" ? `0 0 10px ${goalTheme.base}` : "none",
                    }}
                  />

                  {/* Header Row: Title & Actions */}
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-2 md:gap-3 mb-2.5 md:mb-4 w-full pl-1.5 md:pl-2">
                    <div className="flex-1 min-w-0 flex gap-2.5 md:gap-3">
                      {isSelectMode && (
                        <div className={`mt-1 shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors ${selectedGoalIds.includes(goal.id) ? 'bg-red-500 border-red-500' : 'border-border-subtle'}`}>
                          {selectedGoalIds.includes(goal.id) && (
                            <Check size={12} className="text-white" strokeWidth={3} />
                          )}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        {editingGoalId === goal.id ? (
                          <div className="flex flex-col gap-2 mb-2">
                            <input 
                              type="text" 
                              value={editGoalTitle} 
                              onChange={e => setEditGoalTitle(e.target.value)} 
                              className={styles.inputField}
                            />
                            {!simple && (
                              <>
                                <textarea 
                                  value={editGoalDescription} 
                                  onChange={e => setEditGoalDescription(e.target.value)} 
                                  className={`${styles.inputField} min-h-14 md:min-h-16 resize-none`}
                                />
                                <GoalColorPicker value={editGoalColor} onChange={setEditGoalColor} />
                              </>
                            )}
                          </div>
                        ) : (
                          <>
                            <h3 className="text-base md:text-xl font-bold font-sans tracking-wide leading-tight group-hover:text-accent-text-light transition-colors break-words" style={{ color: "var(--ink)" }}>
                              {goal.title}
                            </h3>
                            {goal.description && !simple && (
                              <div className="mt-1 md:mt-1.5 text-[11px] md:text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                                <MarkdownRenderer content={goal.description} compact />
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Status badge & Micro-actions */}
                    <div className="flex items-center justify-between md:justify-end gap-2 md:gap-2.5 w-full md:w-auto shrink-0">
                      <span
                        data-simple-hide
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 md:px-2.5 md:py-1 rounded-full text-[10px] md:text-[11px] font-bold font-mono tracking-wider uppercase border shadow-sm"
                        style={{
                          backgroundColor: goalTheme.dim,
                          borderColor: goalTheme.mid,
                          color: goal.status === "ACTIVE" ? goalTheme.base : "var(--muted)",
                        }}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${goal.status === "ACTIVE" ? "animate-pulse" : ""}`}
                          style={{ backgroundColor: goalTheme.base }}
                        />
                        {goal.status}
                      </span>

                      <div className="flex items-center gap-1">
                        {editingGoalId === goal.id ? (
                          <>
                            <button
                              onClick={() => handleSaveGoal(goal.id)}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold text-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 transition-all flex items-center gap-1 cursor-pointer"
                            >
                              <Check size={12} />
                              Save
                            </button>
                            <button
                              onClick={() => setEditingGoalId(null)}
                              className={styles.ghostBtn}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => {
                                setEditingGoalId(goal.id);
                                setEditGoalTitle(goal.title);
                                setEditGoalDescription(goal.description || "");
                                setEditGoalColor((goal.color as GoalColorToken) || "EMERALD");
                              }}
                              className={styles.actionIconBtn}
                              title="Edit Objective"
                              aria-label="Edit Objective"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              onClick={() => handleDeleteGoal(goal.id)}
                              className={`${styles.actionIconBtn} ${styles.actionIconBtnDelete}`}
                              title="Abandon Objective"
                              aria-label="Abandon Objective"
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Super Simple: just a progress bar */}
                  {simple && (
                    <div className="flex items-center gap-3 pl-1.5 md:pl-2" aria-label={`${totalQuests > 0 ? Math.round((completedQuests / totalQuests) * 100) : 0}% complete`}>
                      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: "var(--subtle-line)" }}>
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${totalQuests > 0 ? Math.round((completedQuests / totalQuests) * 100) : 0}%`,
                            backgroundColor: goalTheme.base,
                          }}
                        />
                      </div>
                      <span className="text-xs font-mono font-bold shrink-0" style={{ color: "var(--muted)" }}>
                        {totalQuests > 0 ? Math.round((completedQuests / totalQuests) * 100) : 0}%
                      </span>
                    </div>
                  )}

                  {/* Telemetry & Metrics Row */}
                  <div data-simple-hide className="flex flex-wrap items-center gap-1.5 md:gap-2 mb-2.5 md:mb-4 pl-1.5 md:pl-2">
                    {/* Timeline Badge */}
                    <div
                      className={`${styles.telemetryChip} ${
                        isOverdue
                          ? "!bg-rose-500/10 !border-rose-500/30 !text-rose-500"
                          : ""
                      }`}
                    >
                      <Calendar size={12} className={isOverdue ? "text-rose-500 shrink-0" : "opacity-60 shrink-0"} />
                      <span className="tracking-wider text-[10px] md:text-[11px] font-semibold uppercase font-sans opacity-70">
                        Timeline:
                      </span>
                      {goal.targetDate ? (
                        <span className="flex flex-col leading-tight">
                          <strong
                            className={isOverdue ? "text-rose-500" : ""}
                            style={!isOverdue ? { color: goalTheme.base } : {}}
                          >
                            {formatGoalDeadline(goal.targetDate)}
                          </strong>
                          <span className="text-[9.5px] md:text-[10px] opacity-60 font-mono">
                            {formatTargetDateLabel(goal.targetDate)}
                          </span>
                        </span>
                      ) : (
                        <strong style={{ color: goalTheme.base }}>
                          {goal.targetWeeks} weeks
                        </strong>
                      )}
                    </div>

                    {/* Intensity Badge */}
                    <div className={styles.telemetryChip}>
                      <StreakFlameIcon size={12} className="text-amber-500 shrink-0" />
                      <span className="tracking-wider text-[10px] md:text-[11px] font-semibold uppercase font-sans opacity-70">
                        Intensity:
                      </span>
                      <strong>
                        {goal.effortLevel === "RELAXED"
                          ? "Casual"
                          : goal.effortLevel === "NORMAL"
                          ? "Standard"
                          : goal.effortLevel === "INTENSE"
                          ? "Focused"
                          : "Hardcore"}
                      </strong>
                    </div>

                    {/* Quests Count Badge */}
                    <div className={styles.telemetryChip}>
                      <QuestEmblemIcon size={12} className="shrink-0" style={{ color: goalTheme.base }} />
                      <span className="tracking-wider text-[10px] md:text-[11px] font-semibold uppercase font-sans opacity-70">
                        Quests:
                      </span>
                      <strong>{totalQuests}</strong>
                      {totalQuests > 0 && (
                        <span className="text-[10px] md:text-[11px] opacity-60 font-mono">
                          ({completedQuests} done)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Deadline Action Button Row */}
                  <div data-simple-hide className="flex gap-1.5 md:gap-2 pl-1.5 md:pl-2">
                    {editingDeadlineId === goal.id ? (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 rounded-xl border border-border-subtle bg-surface-1 w-full sm:w-auto">
                        <div className="w-full sm:w-64">
                          <CustomDatePicker
                            value={newDeadline}
                            onChange={setNewDeadline}
                            minDate={todayStr}
                            placeholder="Pick deadline..."
                            compact
                          />
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => handleSaveDeadline(goal.id)}
                            disabled={!newDeadline}
                            className="px-3 py-1.5 bg-accent-primary text-white rounded-lg text-xs font-bold hover:brightness-110 disabled:opacity-50 transition-all font-sans uppercase cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => {
                              setEditingDeadlineId(null);
                              setNewDeadline("");
                            }}
                            className={styles.ghostBtn}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setEditingDeadlineId(goal.id);
                          setNewDeadline(goal.targetDate || todayStr);
                        }}
                        className={styles.ghostBtn}
                      >
                        <CalendarClock size={13} />
                        <span>Edit deadline</span>
                      </button>
                    )}
                  </div>
              </>
            );
          };

          const getGoalCardAttrs = (goal: Goal) => ({
            className: `${styles.card} p-3.5 md:p-6 w-full group ${
              isSelectMode ? 'cursor-pointer' : ''
            } ${
              isSelectMode && selectedGoalIds.includes(goal.id)
                ? "!bg-red-950/20 !border-red-500/50"
                : ""
            }`,
            style: {
              overflow: editingDeadlineId === goal.id ? "visible" : "hidden",
              zIndex: editingDeadlineId === goal.id ? 40 : 1,
            },
            onClick: () => {
              if (isSelectMode) {
                setSelectedGoalIds(prev => 
                  prev.includes(goal.id) ? prev.filter(id => id !== goal.id) : [...prev, goal.id]
                );
              }
            },
          });

          if (goals.length > 40) {
            return (
              <VirtualList
                items={goals}
                threshold={40}
                windowScroll
                estimateItemHeight={216}
                gap={16}
                className="flex flex-col gap-4"
                getKey={(goal) => goal.id}
                renderItem={(goal) => (
                  <div key={goal.id} {...getGoalCardAttrs(goal)}>
                    {renderGoalCardBody(goal)}
                  </div>
                )}
              />
            );
          }

          return (
          <AnimatePresence mode="popLayout">
            {goals.map((goal) => (
                <motion.div 
                  key={goal.id} 
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -10 }}
                  transition={{ type: "spring", damping: 25, stiffness: 350 }}
                  {...getGoalCardAttrs(goal)}
                >
                  {renderGoalCardBody(goal)}
                </motion.div>
            ))}
          </AnimatePresence>
          );
        })()}
      </div>

      {/* ─── Manual Objective Modal ──────────────────────── */}
      <AnimatePresence>
        {isNewGoalPanelOpen && (
          <motion.div
            key="new-goal-modal-backdrop"
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              className={styles.modalOverlay}
              onClick={() => setIsNewGoalPanelOpen(false)}
            />

            <motion.div
              key="new-goal-modal-content"
              variants={bottomSheetVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className={`${styles.modalContent} relative z-20 w-full max-w-lg sm:max-w-2xl max-h-[88dvh] md:max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 md:p-7 flex flex-col gap-3.5 md:gap-5`}
            >
              {/* Specular Top Highlight */}
              <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-accent-primary to-transparent opacity-60 pointer-events-none" />

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div data-simple-hide className="flex items-center gap-1.5 md:gap-2 mb-0.5 md:mb-1">
                    <span className={styles.eyebrowDot} />
                    <span className={styles.eyebrow}>
                      Scholar Directive
                    </span>
                  </div>
                  <h2 className={styles.title}>
                    {simple ? "New goal" : <>Establish <em>Objective</em></>}
                  </h2>
                </div>
                <button 
                  onClick={() => setIsNewGoalPanelOpen(false)}
                  className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center transition-colors cursor-pointer text-text-muted hover:text-text-primary shrink-0"
                >
                  <X size={16} />
                </button>
              </div>
              
              <form onSubmit={handleCreateGoal} className="flex flex-col gap-3 md:gap-4 flex-1 pb-2 md:pb-6">
                <div>
                  <label className="block mb-1 md:mb-1.5 text-[11px] md:text-xs font-bold uppercase tracking-wider font-sans" style={{ color: "var(--muted)" }}>
                    {simple ? "Name" : "Objective Title"}
                  </label>
                  <input
                    type="text"
                    required
                    className={styles.inputField}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={simple ? "Name" : "e.g. Master CAIE AS Pure Maths Chapter 1-3"}
                  />
                </div>
                
                <div data-simple-hide>
                  <label className="block mb-1 md:mb-1.5 text-[11px] md:text-xs font-bold uppercase tracking-wider font-sans" style={{ color: "var(--muted)" }}>
                    Description & Milestones (Optional)
                  </label>
                  <textarea
                    className={`${styles.inputField} min-h-16 md:min-h-24 resize-none`}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Break down syllabus coverage, chapters, and topics..."
                  />
                </div>
                
                {/* Cyber Accent Color Selector */}
                <div data-simple-hide>
                  <label className="block mb-1.5 md:mb-2 text-[11px] md:text-xs font-bold uppercase tracking-wider font-sans" style={{ color: "var(--muted)" }}>
                    Accent Theme
                  </label>
                  <GoalColorPicker value={goalColor} onChange={setGoalColor} />
                </div>
                
                {/* Target Date Input (Synchronized with Timeline Slider) */}
                <div data-simple-hide>
                  <div className="flex items-center justify-between mb-1 md:mb-1.5">
                    <label className="text-[11px] md:text-xs font-bold uppercase tracking-wider font-sans" style={{ color: "var(--muted)" }}>
                      Target Date
                    </label>
                    <span className="text-[10.5px] md:text-[11px] font-mono text-accent-text-light font-bold">
                      {formatTargetDateLabel(sliderTargetDate)}
                    </span>
                  </div>
                  <CustomDatePicker
                    value={sliderTargetDate}
                    minDate={todayStr}
                    placeholder="Select target deadline date..."
                    onChange={(dateStr) => {
                      if (!dateStr) return;
                      const weeks = targetDateToWeeks(dateStr, todayStr);
                      if (weeks !== null) setTargetWeeks(weeks);
                    }}
                  />
                </div>

                <div data-simple-hide>
                  <div className="flex items-center justify-between mb-1 md:mb-1.5">
                    <label className="text-[11px] md:text-xs font-bold uppercase tracking-wider font-sans" style={{ color: "var(--muted)" }}>
                      Timeline: {targetWeeks} {targetWeeks === 1 ? "Week" : "Weeks"}
                    </label>
                    <span className="text-[10.5px] md:text-[11px] font-mono text-accent-text-light font-bold">
                      {targetWeeks * 7} Days
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="52"
                    value={targetWeeks}
                    onChange={(e) => setTargetWeeks(Number(e.target.value))}
                    className="w-full accent-accent-primary cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono mt-1" style={{ color: "var(--muted)" }}>
                    <span>1 Week</span>
                    <span>1 Month</span>
                    <span>6 Months</span>
                    <span>1 Year</span>
                  </div>
                </div>
                
                <div data-simple-hide>
                  <label className="block mb-1 md:mb-1.5 text-[11px] md:text-xs font-bold uppercase tracking-wider font-sans" style={{ color: "var(--muted)" }}>
                    Daily Effort Level
                  </label>
                  <select
                    className={styles.inputField}
                    value={effortLevel}
                    onChange={(e) => setEffortLevel(e.target.value)}
                  >
                    <option value="LIGHT">Casual (1 hour/day)</option>
                    <option value="NORMAL">Standard (2 hours/day)</option>
                    <option value="INTENSE">Focused (4 hours/day)</option>
                    <option value="EXTREME">Hardcore (6+ hours/day)</option>
                  </select>
                </div>
                
                <div className="mt-auto pt-2 md:pt-4 flex flex-col gap-2">
                  <button
                    type="submit"
                    className={`w-full py-2.5 md:py-3.5 ${styles.btnPrimaryAction}`}
                  >
                    {simple ? "Save" : "COMMIT OBJECTIVE"}
                  </button>
                  {simple && (
                    <button
                      type="button"
                      onClick={() => setIsNewGoalPanelOpen(false)}
                      className={`w-full ${styles.ghostBtn}`}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Curated 6-token cyber/neon swatch picker for objective accent theming.
 * Fully controlled via value/onChange.
 */
function GoalColorPicker({
  value,
  onChange,
}: {
  value: GoalColorToken;
  onChange: (token: GoalColorToken) => void;
}) {
  return (
    <div className="grid grid-cols-6 gap-2 items-center">
      {GOAL_COLOR_TOKENS.map((token) => {
        const theme = GOAL_COLOR_PALETTE[token];
        const isSelected = value === token;
        return (
          <button
            key={token}
            type="button"
            title={theme.name}
            aria-label={`Set ${theme.name} accent`}
            onClick={() => onChange(token)}
            className="relative w-8 h-8 md:w-9 md:h-9 rounded-full transition-all flex items-center justify-center cursor-pointer"
            style={{
              background: theme.swatch,
              boxShadow: isSelected
                ? `0 0 0 2px var(--surface), 0 0 0 4px ${theme.base}, 0 0 12px ${theme.mid}`
                : `0 0 0 1px ${theme.mid}`,
              transform: isSelected ? "scale(1.08)" : "scale(1)",
            }}
          >
            {isSelected && (
              <Check size={16} strokeWidth={3} className="text-white" />
            )}
          </button>
        );
      })}
    </div>
  );
}
