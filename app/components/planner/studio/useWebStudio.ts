"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clockLabel,
  dayLabel,
  diffPlans,
  solve,
  verify,
  type Block,
  type PlanDiff,
  type SolveResult,
  type StudioSettings,
  type Syllabus,
  type SyllabusUnit,
  type WhatIf,
  type WorkItem,
} from "@/lib/planner/kernel";
import {
  invalidateStudioCaches,
  newStudioKey,
  studioClient,
  type BlockEdit,
  type PlanRequest,
  type StudioEvent,
  type StudioProposal,
  type StudioState,
  type StudioWorkflow,
  type SyllabusEdit,
} from "@/lib/planner/studio-client";

export interface StudioActivity {
  workflow: string;
  stages: { stage: string; text: string }[];
  interpretation: string | null;
  strategy: string[];
  items: WorkItem[];
  units: SyllabusUnit[];
  syllabus: { name: string; source: Syllabus["source"] } | null;
  preview: { blocks: Block[]; summary: string; unplaced: number } | null;
  notices: string[];
  text: string;
  running: boolean;
  error: string | null;
}

export interface StudioLocalPreview {
  kind: "move" | "whatif";
  label: string;
  blocks: Block[];
  diff: PlanDiff;
  result: SolveResult;
  pass: boolean;
  ms: number;
  whatIf?: WhatIf;
  move?: { block: string; date: string; start: number };
}

const nowMs = () =>
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();

export function useWebStudio({
  userId,
  authLoading,
  onApplied,
}: {
  userId: number | undefined;
  authLoading: boolean;
  onApplied?: () => void;
}) {
  const [loaded, setLoaded] = useState<{
    ownerId: number | undefined;
    state: StudioState | null;
    error: string | null;
  } | null>(null);
  const [notice, setNotice] = useState<{ text: string; undoable?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [activity, setActivity] = useState<StudioActivity | null>(null);
  const [preview, setPreview] = useState<StudioLocalPreview | null>(null);

  const currentLoaded = !authLoading && loaded?.ownerId === userId ? loaded : null;
  const state = currentLoaded?.state ?? null;
  const error = currentLoaded?.error ?? null;
  const loading = authLoading || (Boolean(userId) && !currentLoaded);

  const setState = useCallback(
    (next: StudioState | null) => {
      setLoaded({ ownerId: userId, state: next, error: null });
    },
    [userId]
  );

  const setError = useCallback(
    (message: string | null) => {
      setLoaded((prev) => ({
        ownerId: userId,
        state: prev && prev.ownerId === userId ? prev.state : null,
        error: message,
      }));
    },
    [userId]
  );

  const keys = useRef(new Map<string, string>());
  const alive = useRef(true);
  const stream = useRef<AbortController | null>(null);
  const announcedRepair = useRef<string | null>(null);

  const keyFor = useCallback((name: string) => {
    let k = keys.current.get(name);
    if (!k) {
      k = newStudioKey();
      keys.current.set(name, k);
    }
    return k;
  }, []);

  const open = useCallback(async () => {
    if (authLoading || !userId) return;
    const controller = new AbortController();
    try {
      const next = await studioClient.open(controller.signal);
      if (!alive.current) return;
      setLoaded({ ownerId: userId, state: next, error: null });
      if (next.repaired) {
        const tag = `${next.version}:${next.repaired.summary}`;
        if (announcedRepair.current !== tag) {
          announcedRepair.current = tag;
          setNotice({ text: `Plan updated: ${next.repaired.summary}` });
        }
      }
    } catch (err) {
      if (!alive.current) return;
      setLoaded({
        ownerId: userId,
        state: null,
        error: err instanceof Error ? err.message : "Could not open the planner.",
      });
    }
  }, [authLoading, userId]);

  useEffect(() => {
    alive.current = true;
    keys.current.clear();
    stream.current?.abort();
    if (authLoading || !userId) return () => { alive.current = false; stream.current?.abort(); };
    const controller = new AbortController();
    void studioClient
      .open(controller.signal)
      .then((next) => {
        if (!alive.current || controller.signal.aborted) return;
        setLoaded({ ownerId: userId, state: next, error: null });
        if (next.repaired) {
          const tag = `${next.version}:${next.repaired.summary}`;
          if (announcedRepair.current !== tag) {
            announcedRepair.current = tag;
            setNotice({ text: `Plan updated: ${next.repaired.summary}` });
          }
        }
      })
      .catch((err) => {
        if (!alive.current || controller.signal.aborted) return;
        setLoaded({
          ownerId: userId,
          state: null,
          error: err instanceof Error ? err.message : "Could not open the planner.",
        });
      });
    return () => {
      alive.current = false;
      controller.abort();
      stream.current?.abort();
    };
  }, [authLoading, userId]);

  const write = useCallback(
    async <T,>(name: string, send: (key: string) => Promise<T>): Promise<T | null> => {
      if (busy) return null;
      setBusy(name);
      setError(null);
      try {
        const value = await send(keyFor(name));
        keys.current.delete(name);
        invalidateStudioCaches();
        return value;
      } catch (err) {
        if (alive.current) {
          setError(err instanceof Error ? err.message : "Could not save that change.");
        }
        return null;
      } finally {
        if (alive.current) setBusy(null);
      }
    },
    [busy, keyFor, setError]
  );

  const run = useCallback(
    async (workflow: StudioWorkflow, label: string): Promise<StudioProposal | null> => {
      stream.current?.abort();
      const controller = new AbortController();
      stream.current = controller;
      setError(null);
      setNotice(null);
      setPreview(null);

      const record: StudioActivity = {
        workflow: workflow.workflow,
        stages: [],
        interpretation: null,
        strategy: [],
        items: [],
        units: [],
        syllabus: null,
        preview: null,
        notices: [],
        text: "",
        running: true,
        error: null,
      };
      setActivity({ ...record });

      let proposal: StudioProposal | null = null;
      const flush = () => {
        if (!alive.current) return;
        setActivity({
          ...record,
          stages: [...record.stages],
          items: [...record.items],
          units: [...record.units],
          strategy: [...record.strategy],
          notices: [...record.notices],
        });
      };

      const onEvent = (event: StudioEvent) => {
        switch (event.type) {
          case "stage": {
            const last = record.stages[record.stages.length - 1];
            if (last?.stage === event.stage) last.text = event.text;
            else record.stages.push({ stage: event.stage, text: event.text });
            break;
          }
          case "interpretation":
            record.interpretation = event.text;
            break;
          case "strategy":
            record.strategy.push(event.text);
            break;
          case "item":
            record.items.push(event.item);
            break;
          case "unit":
            if (!record.units.some((u) => u.title === event.unit.title)) {
              record.units.push(event.unit);
            }
            break;
          case "units_reset":
            record.units = [];
            break;
          case "syllabus":
            record.syllabus = { name: event.name, source: event.source };
            break;
          case "preview":
            record.preview = {
              blocks: event.blocks,
              summary: event.summary,
              unplaced: event.unplaced,
            };
            break;
          case "text":
            record.text += event.delta;
            break;
          case "notice":
            record.notices.push(event.text);
            break;
          case "proposal":
            proposal = event.proposal;
            void studioClient
              .state(controller.signal)
              .then((next) => {
                if (alive.current && !controller.signal.aborted) setState(next);
              })
              .catch(() => undefined);
            break;
          case "error":
            record.error = event.message;
            break;
        }
        flush();
      };

      try {
        await studioClient.stream(workflow, onEvent, controller.signal);
        record.running = false;
        keys.current.delete(label);
        if (proposal) {
          const next = await studioClient.state(controller.signal).catch(() => null);
          if (next && alive.current) setState(next);
          // Once the proposal is ready and visible, clear the finished streaming card to avoid duplication.
          if (alive.current && !record.error && !record.text) setActivity(null);
          else flush();
        } else {
          flush();
        }
        return proposal;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          record.running = false;
          flush();
          return null;
        }
        record.running = false;
        record.error =
          record.error ?? (err instanceof Error ? err.message : "Planning failed.");
        flush();
        keys.current.delete(label);
        return null;
      }
    },
    [setError, setState]
  );

  const command = useCallback(
    (text: string) =>
      run({ workflow: "command", key: keyFor(`command:${text}`), text }, `command:${text}`),
    [run, keyFor]
  );

  const addGoal = useCallback(
    (
      input: {
        title?: string;
        type?: string;
        due?: string | null;
        subjectId?: number | null;
        notes?: string;
        goalKey?: string;
      } & PlanRequest
    ) =>
      run(
        { workflow: "add_goal", key: keyFor(`goal:${input.goalKey ?? input.title}`), ...input },
        `goal:${input.goalKey ?? input.title}`
      ),
    [run, keyFor]
  );

  const answer = useCallback(
    (question: string, reply: string) =>
      run(
        { workflow: "answer", key: keyFor(`answer:${question}:${reply}`), question, answer: reply },
        `answer:${question}:${reply}`
      ),
    [run, keyFor]
  );

  const recheck = useCallback(
    (goal: string, note: string | null) =>
      run(
        { workflow: "recheck", key: keyFor(`recheck:${goal}:${note ?? ""}`), goal, note },
        `recheck:${goal}:${note ?? ""}`
      ),
    [run, keyFor]
  );

  const ask = useCallback((text: string) => run({ workflow: "question", text }, "question"), [run]);

  const cancelRun = useCallback(() => {
    stream.current?.abort();
    setActivity((curr) => (curr ? { ...curr, running: false } : curr));
  }, []);

  const dismissActivity = useCallback(() => setActivity(null), []);

  const accept = useCallback(
    async (proposal: StudioProposal) => {
      const value = await write(`accept:${proposal.id}`, (key) =>
        studioClient.accept(proposal.id, key)
      );
      if (!value) return;
      setState(value.state);
      setActivity(null);
      setPreview(null);
      if (value.rebased) {
        setNotice({
          text: "Your week changed while you were reviewing, so the proposal was updated. Review it again before accepting.",
        });
      } else if (value.committed) {
        setNotice({
          text: value.committed.summary || "Plan added to your Quests & Calendar.",
          undoable: true,
        });
        onApplied?.();
      }
    },
    [write, onApplied, setState]
  );

  const discard = useCallback(async (proposal: StudioProposal) => {
    setError(null);
    try {
      const { state: next } = await studioClient.discard(proposal.id);
      if (alive.current) {
        setState(next);
        setActivity(null);
      }
    } catch (err) {
      if (alive.current) {
        setError(err instanceof Error ? err.message : "Could not discard proposal.");
      }
    }
  }, [setError, setState]);

  const undo = useCallback(async () => {
    const value = await write("undo", (key) => studioClient.undo(key));
    if (!value) return;
    setState(value.state);
    setPreview(null);
    setNotice({ text: value.committed.summary ? `Undone: ${value.committed.summary}` : "Undone." });
    onApplied?.();
  }, [write, onApplied, setState]);

  const direct = useCallback(
    async (edits: BlockEdit[], name: string) => {
      const value = await write(name, (key) => studioClient.direct(key, edits));
      if (!value) return false;
      setState(value.state);
      setPreview(null);
      setNotice({ text: value.committed.summary || "Plan updated.", undoable: true });
      onApplied?.();
      return true;
    },
    [write, onApplied, setState]
  );

  const previewMove = useCallback(
    (blockId: string, date: string, start: number): StudioLocalPreview | null => {
      if (!state) return null;
      const t0 = nowMs();
      const target = state.blocks.find((b) => b.id === blockId);
      if (!target) return null;
      const length = target.end - target.start;
      const edited = state.blocks.map((b) =>
        b.id === blockId ? { ...b, date, start, end: start + length, pinned: true } : b
      );
      const input = {
        snapshot: state.snapshot,
        model: state.model,
        blocks: edited,
        mode: "repair" as const,
      };
      const result = solve(input);
      const verification = verify(input, result);
      const diff = diffPlans(
        { model: state.model, blocks: state.blocks },
        { model: state.model, blocks: result.blocks },
        state.snapshot.today
      );
      const day = state.snapshot.days.find((d) => d.date === date);
      const clash = day?.busy.find((b) => start < b.end && start + length > b.start);
      const next: StudioLocalPreview = {
        kind: "move",
        label: `Move to ${dayLabel(date)} ${clockLabel(start)}${clash ? ` (over ${clash.title})` : ""}`,
        blocks: result.blocks,
        diff,
        result,
        pass: verification.pass,
        ms: Math.round(nowMs() - t0),
        move: { block: blockId, date, start },
      };
      setPreview(next);
      return next;
    },
    [state]
  );

  const commitMove = useCallback(
    (block: string, date: string, start: number) =>
      direct([{ kind: "move", block, date, start }], `move:${block}:${date}:${start}`),
    [direct]
  );

  const previewWhatIf = useCallback(
    (whatIf: WhatIf, label: string): StudioLocalPreview | null => {
      if (!state) return null;
      const t0 = nowMs();
      const input = {
        snapshot: state.snapshot,
        model: state.model,
        blocks: state.blocks,
        whatIf,
      };
      const result = solve(input);
      const verification = verify(input, result);
      const diff = diffPlans(
        { model: state.model, blocks: state.blocks },
        { model: state.model, blocks: result.blocks },
        state.snapshot.today
      );
      const next: StudioLocalPreview = {
        kind: "whatif",
        label,
        blocks: result.blocks,
        diff,
        result,
        pass: verification.pass,
        ms: Math.round(nowMs() - t0),
        whatIf,
      };
      setPreview(next);
      return next;
    },
    [state]
  );

  const keepWhatIf = useCallback(
    async (whatIf: WhatIf) => {
      const value = await write(`whatif:${JSON.stringify(whatIf)}`, (key) =>
        studioClient.whatIf(key, whatIf)
      );
      if (value) {
        setState(value.state);
        setPreview(null);
      }
    },
    [write, setState]
  );

  const editSyllabus = useCallback(
    async (edit: SyllabusEdit) => {
      const value = await write(`syllabus:${JSON.stringify(edit)}`, (key) =>
        studioClient.syllabus(key, edit)
      );
      if (value) {
        setState(value.state);
        setPreview(null);
        setActivity(null);
        return true;
      }
      return false;
    },
    [write, setState]
  );

  const feedback = useCallback(async (goal: string, verdict: "accurate" | "dismissed") => {
    try {
      const { state: next } = await studioClient.feedback(goal, verdict);
      if (alive.current) {
        setState(next);
        if (verdict === "accurate") setNotice({ text: "Thanks — your plan stays as it is." });
      }
    } catch (err) {
      if (alive.current) {
        setError(err instanceof Error ? err.message : "Could not record feedback.");
      }
    }
  }, [setError, setState]);

  const saveSettings = useCallback(async (patch: Partial<StudioSettings>) => {
    setBusy("settings");
    setError(null);
    try {
      const { state: next } = await studioClient.settings(patch);
      if (alive.current) {
        setState(next);
        setNotice({ text: "Planning settings saved." });
      }
    } catch (err) {
      if (alive.current) {
        setError(err instanceof Error ? err.message : "Could not save settings.");
      }
    } finally {
      if (alive.current) setBusy(null);
    }
  }, [setError, setState]);

  const explainSentence = useCallback(async (block: string) => {
    try {
      const result = (await studioClient.stream(
        { workflow: "explain", block },
        () => undefined
      )) as { sentence?: string | null } | null;
      return result?.sentence ?? null;
    } catch {
      return null;
    }
  }, []);

  const view = useMemo(() => {
    if (!state) return null;
    const blocks = (preview?.blocks ??
      activity?.preview?.blocks ??
      state.proposal?.result.blocks ??
      state.plan.blocks) as Block[];
    return {
      blocks,
      source: preview
        ? preview.kind
        : activity?.preview
          ? ("stream" as const)
          : state.proposal
            ? ("proposal" as const)
            : ("plan" as const),
    };
  }, [state, preview, activity]);

  return {
    state,
    loading,
    error,
    setError,
    notice,
    dismissNotice: () => setNotice(null),
    busy,
    activity,
    preview,
    view,
    open,
    command,
    addGoal,
    answer,
    recheck,
    ask,
    cancelRun,
    dismissActivity,
    accept,
    discard,
    undo,
    direct,
    previewMove,
    commitMove,
    previewWhatIf,
    keepWhatIf,
    clearPreview: () => setPreview(null),
    editSyllabus,
    feedback,
    saveSettings,
    explainSentence,
  };
}

export type WebStudio = ReturnType<typeof useWebStudio>;
