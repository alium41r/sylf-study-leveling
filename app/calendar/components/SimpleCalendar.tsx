"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Clock3, Flag, Plus, Shield } from "lucide-react";
import { TimezoneService } from "@/lib/timezone-service";
import {
  dateLabel,
  eventTime,
  eventsOnDate,
  monthDates,
  shiftMonth,
} from "@/lib/calendar/dates";
import { resolveGoalColor } from "@/lib/goal-theme";
import type { CalendarEvent } from "@/lib/calendar/contracts";
import CalendarEditor, { type EditorSelection } from "./CalendarEditor";
import { useCalendarWorkspace } from "./useCalendarWorkspace";
import styles from "./SimpleCalendar.module.css";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function formatStudyDuration(minutes: number): string {
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  return `${minutes}m`;
}

function eventAccentStyle(color: string): CSSProperties {
  const theme = resolveGoalColor(color);
  return { "--ev-color": theme.base } as CSSProperties;
}

export default function SimpleCalendar({
  userId,
  timezone,
}: {
  userId: number;
  timezone: string;
}) {
  const today = useMemo(() => TimezoneService.getUserLocalDate(timezone), [timezone]);
  const [cursor, setCursor] = useState(today);
  const [selected, setSelected] = useState(today);
  const [editor, setEditor] = useState<EditorSelection | null>(null);

  const visibleDates = useMemo(() => monthDates(cursor), [cursor]);
  const data = useCalendarWorkspace(userId, visibleDates);
  const activeMonth = cursor.slice(0, 7);

  const selectedDayEvents = useMemo(
    () => eventsOnDate(data.personal.events, selected, timezone),
    [data.personal.events, selected, timezone]
  );
  const selectedDaySummary = data.days.get(selected);
  const selectedDayMilestones = useMemo(
    () =>
      data.milestones.filter(
        (m) => (m.date || m.targetDate.slice(0, 10)) === selected
      ),
    [data.milestones, selected]
  );
  const isSelectedRestDay = Boolean(
    selectedDaySummary?.isRestDay || data.floating.has(selected)
  );
  const isTodaySelected = selected === today;
  const isTodayMonth = activeMonth === today.slice(0, 7);

  const goMonth = (delta: number) => {
    const next = shiftMonth(cursor, delta);
    setCursor(next);
    setSelected(`${next.slice(0, 7)}-01`);
  };

  const goToday = () => {
    setCursor(today);
    setSelected(today);
  };

  const openNewEvent = (date: string) => {
    setEditor({ kind: "event", date });
  };

  const openEditEvent = (event: CalendarEvent) => {
    setEditor({ kind: "event", date: selected, item: event });
  };

  return (
    <section
      className={styles.root}
      aria-label="Calendar"
      data-testid="simple-calendar"
    >
      {/* Clean single-row header */}
      <header className={styles.header}>
        <div className={styles.monthGroup}>
          <h2 className={styles.monthTitle}>
            {dateLabel(cursor, { month: "long", year: "numeric" })}
          </h2>
          <div className={styles.navButtons}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => goMonth(-1)}
              aria-label="Previous month"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => goMonth(1)}
              aria-label="Next month"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className={styles.headerActions}>
          {(!isTodayMonth || !isTodaySelected) && (
            <button
              type="button"
              className={styles.todayBtn}
              onClick={goToday}
            >
              Today
            </button>
          )}
          <button
            type="button"
            className={styles.addBtn}
            onClick={() => openNewEvent(selected)}
            data-testid="simple-calendar-add-btn"
          >
            <Plus size={16} aria-hidden="true" />
            <span>Event</span>
          </button>
        </div>
      </header>

      <div className={styles.body}>
        {/* Compact, distraction-free Month Grid */}
        <div className={styles.monthCard}>
          <div className={styles.weekdays} aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day} className={styles.weekday}>
                {day}
              </span>
            ))}
          </div>

          <div className={styles.grid} role="grid" aria-label="Month days">
            {visibleDates.map((date) => {
              const inMonth = date.slice(0, 7) === activeMonth;
              const isToday = date === today;
              const isSelected = date === selected;
              const dayEvents = eventsOnDate(data.personal.events, date, timezone);
              const daySummary = data.days.get(date);
              const hasStudy = Boolean(daySummary && daySummary.totalMinutes > 0);
              const hasMilestone = data.milestones.some(
                (m) => (m.date || m.targetDate.slice(0, 10)) === date
              );
              const isRest = Boolean(daySummary?.isRestDay || data.floating.has(date));

              return (
                <button
                  key={date}
                  type="button"
                  role="gridcell"
                  aria-selected={isSelected}
                  aria-current={isToday ? "date" : undefined}
                  aria-label={dateLabel(date, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}
                  data-date={date}
                  data-outside={!inMonth ? "true" : undefined}
                  data-today={isToday ? "true" : undefined}
                  data-selected={isSelected ? "true" : undefined}
                  className={styles.cell}
                  onClick={() => {
                    setSelected(date);
                    if (!inMonth) setCursor(date);
                  }}
                >
                  <span className={styles.dayNum}>{Number(date.slice(8))}</span>
                  <span className={styles.dots} aria-hidden="true">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <i
                        key={ev.id}
                        className={styles.dot}
                        style={eventAccentStyle(ev.color)}
                      />
                    ))}
                    {hasMilestone && <i className={`${styles.dot} ${styles.dotMilestone}`} />}
                    {dayEvents.length === 0 && !hasMilestone && hasStudy && (
                      <i className={`${styles.dot} ${styles.dotStudy}`} />
                    )}
                    {dayEvents.length === 0 && !hasMilestone && !hasStudy && isRest && (
                      <i className={`${styles.dot} ${styles.dotRest}`} />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Essentials Panel */}
        <aside
          className={styles.agendaCard}
          aria-label="Selected day details"
          data-testid="simple-calendar-agenda"
        >
          <div className={styles.agendaHead}>
            <div className={styles.agendaTitleRow}>
              <h3 className={styles.agendaDate}>
                {dateLabel(selected, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </h3>
              {isTodaySelected && <span className={styles.todayPill}>Today</span>}
            </div>
            <div className={styles.agendaMeta}>
              {selectedDaySummary && selectedDaySummary.totalMinutes > 0 && (
                <span className={styles.metaChip}>
                  <Clock3 size={12} aria-hidden="true" />
                  {formatStudyDuration(selectedDaySummary.totalMinutes)}
                </span>
              )}
              {isSelectedRestDay && (
                <span className={styles.metaChip}>
                  <Shield size={12} aria-hidden="true" />
                  Rest day
                </span>
              )}
            </div>
          </div>

          <div className={styles.agendaList}>
            {selectedDayMilestones.map((milestone) => (
              <div
                key={`milestone-${milestone.id}`}
                className={styles.itemRow}
                style={eventAccentStyle(milestone.color)}
              >
                <span className={styles.itemBar} aria-hidden="true" />
                <div className={styles.itemContent}>
                  <span className={styles.itemTitle}>{milestone.title}</span>
                  <span className={styles.itemSub}>
                    <Flag size={11} aria-hidden="true" />
                    Goal deadline
                  </span>
                </div>
              </div>
            ))}

            {selectedDayEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                className={`${styles.itemRow} ${styles.itemBtn}`}
                style={eventAccentStyle(ev.color)}
                onClick={() => openEditEvent(ev)}
              >
                <span className={styles.itemBar} aria-hidden="true" />
                <div className={styles.itemContent}>
                  <span className={styles.itemTitle}>{ev.title}</span>
                  <span className={styles.itemSub}>{eventTime(ev, timezone)}</span>
                </div>
              </button>
            ))}

            {selectedDayEvents.length === 0 && selectedDayMilestones.length === 0 && (
              <div className={styles.emptyDay}>
                <p>No events</p>
                <button
                  type="button"
                  className={styles.emptyAddBtn}
                  onClick={() => openNewEvent(selected)}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Add event</span>
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {editor && (
        <CalendarEditor
          selection={editor}
          timezone={timezone}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            data.reload();
          }}
        />
      )}
    </section>
  );
}
