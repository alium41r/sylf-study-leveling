import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-transport";

export interface DeskSubject { id: number; name: string }
export interface DeskQuest { id: number; title: string; status?: string; subjectId?: number | null; subject?: { name?: string } | null }

/** What one choice at the desk starts: the same values the Timer page puts in the Focus address. */
export interface DeskTarget { subjectId: string | null; subjectName: string; questId: string | null }

export const JUST_FOCUS: DeskTarget = { subjectId: null, subjectName: "Focus Session", questId: null };
export const subjectTarget = (subject: DeskSubject): DeskTarget => ({ subjectId: String(subject.id), subjectName: subject.name, questId: null });
export const questTarget = (quest: DeskQuest): DeskTarget => ({
  subjectId: quest.subjectId ? String(quest.subjectId) : null,
  subjectName: quest.subject?.name || quest.title,
  questId: String(quest.id),
});

const ACTIVE = ["PENDING", "IN_PROGRESS", "ACTIVE"];

/** The person's subjects and active quests, from the endpoints the Timer page reads. */
export function useDeskData(userId: number) {
  const [data, setData] = useState<{ status: "loading" | "ready" | "failed"; subjects: DeskSubject[]; quests: DeskQuest[] }>(
    { status: "loading", subjects: [], quests: [] },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const [subjects, quests] = await Promise.all([apiFetch("/api/subjects"), apiFetch("/api/quests")]);
        if (!subjects.ok || !quests.ok) throw new Error("not loaded");
        const [s, q] = await Promise.all([subjects.json(), quests.json()]);
        if (gone) return;
        setData({
          status: "ready",
          subjects: Array.isArray(s) ? s : [],
          quests: Array.isArray(q) ? (q as DeskQuest[]).filter((quest) => ACTIVE.includes(quest.status ?? "")) : [],
        });
      } catch {
        if (!gone) setData((last) => ({ ...last, status: "failed" }));
      }
    })();
    return () => { gone = true; };
  }, [userId, attempt]);

  const reload = useCallback(() => {
    setData((last) => ({ ...last, status: "loading" }));
    setAttempt((n) => n + 1);
  }, []);
  return { ...data, reload };
}
