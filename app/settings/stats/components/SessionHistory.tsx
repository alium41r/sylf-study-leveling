"use client";

import { useState } from "react";
import { ChevronDown, Clock, Trophy } from "lucide-react";
import { HubCard, HubEmpty, HubLink, HubSheet } from "../../components/hub";
import { duration } from "./stats-format";
import styles from "./Stats.module.css";

export interface SessionLogEntry {
  id: number;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number;
  durationSeconds: number;
  breakSeconds: number;
  focusRate: number;
  subjectName: string | null;
  subjectColor: string | null;
  questTitle: string | null;
}

const STRIP = 14;
const PAGE = 6;

/** Tile with the latest sessions as coloured bars; opens the full list in a sheet. */
export function SessionHistory({
  sessions,
  longestSeconds,
  timeZone,
}: {
  sessions: SessionLogEntry[];
  longestSeconds: number;
  timeZone?: string;
}) {
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(PAGE);
  if (!sessions.length)
    return (
      <HubCard span={2} title="Sessions" as="section">
        <HubEmpty icon={<Clock size={22} />} title="No sessions yet" action={<HubLink href="/timer">Start</HubLink>} />
      </HubCard>
    );
  const recent = sessions.slice(0, STRIP).reverse();
  const max = Math.max(...recent.map((s) => s.durationSeconds), 1);
  return (
    <>
      <HubCard
        span={2}
        title="Sessions"
        label={`Session history, ${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`}
        onClick={() => setOpen(true)}
      >
        <span className={styles.strip} aria-hidden="true">
          {recent.map((session, index) => (
            <i
              key={session.id}
              className={index === recent.length - 1 ? styles.newest : undefined}
              style={{
                height: `${Math.max(12, (session.durationSeconds / max) * 100)}%`,
                background: session.subjectColor || "var(--accent-primary)",
              }}
            />
          ))}
        </span>
        <span className={styles.stripMeta}>
          <strong>{sessions.length}</strong>
          <span>
            <Trophy size={13} aria-hidden="true" />
            {longestSeconds > 0 ? duration(longestSeconds) : "—"}
          </span>
        </span>
      </HubCard>
      <HubSheet
        open={open}
        onClose={() => {
          setOpen(false);
          setVisible(PAGE);
        }}
        title="Sessions"
      >
        <div className={styles.sheetList}>
          <p className={styles.longest}>
            <Trophy size={14} aria-hidden="true" />
            <span>Longest</span>
            <strong>{longestSeconds > 0 ? duration(longestSeconds) : "—"}</strong>
          </p>
          {sessions.slice(0, visible).map((session) => {
            const started = new Date(session.startedAt);
            return (
              <div className={styles.sessionRow} key={session.id}>
                <i style={{ background: session.subjectColor || "var(--accent-primary)" }} aria-hidden="true" />
                <div className={styles.sessionMain}>
                  <strong>{session.subjectName || "General focus"}</strong>
                  {session.questTitle && <small>{session.questTitle}</small>}
                  <span className={styles.sessionPills}>
                    {session.breakSeconds > 0 && <span>{duration(session.breakSeconds)} break</span>}
                    {session.focusRate > 0 && <span>{session.focusRate}% focus rate</span>}
                    {!session.endedAt && <span>In progress</span>}
                  </span>
                </div>
                <time dateTime={session.startedAt}>
                  {started.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone })}
                  <small>{started.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", timeZone })}</small>
                </time>
                <strong className={styles.sessionDuration}>{duration(session.durationSeconds)}</strong>
              </div>
            );
          })}
          {visible < sessions.length && (
            <div className={styles.more}>
              <button type="button" onClick={() => setVisible((n) => n + 10)}>
                Show more <ChevronDown size={14} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => setVisible(sessions.length)}>
                View all {sessions.length} sessions
              </button>
            </div>
          )}
        </div>
      </HubSheet>
    </>
  );
}
