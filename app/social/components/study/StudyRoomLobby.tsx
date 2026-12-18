"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MoreHorizontal, Pencil, Trash2, Users } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { useStudyRoomOccupancy } from "@/app/hooks/useStudyRoomOccupancy";
import { useStudyTogether } from "@/app/hooks/useStudyTogether";
import { studyRoomScopeKey, type StudyRoomOccupant, type StudyRoomScope } from "@/lib/study-rooms/contracts";
import styles from "./StudyRoomLobby.module.css";

export interface StudyRoomLobbyProps {
  scope: StudyRoomScope;
  title: string;
  topic?: string;
  canManage?: boolean;
  onRename?: () => void;
  onDelete?: () => void;
}

function formatRoomTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m`;
}

function OccupantTile({ occupant }: { occupant: StudyRoomOccupant }) {
  const label = occupant.name || occupant.username;
  const onBreak = occupant.timerState === "PAUSED";
  const stateLabel = occupant.timerState === "FOCUSING" ? "Focusing" : onBreak ? "On a break" : "Getting ready";
  return (
    <li className={styles.tile}>
      <span className={styles.avatarWrap}>
        {occupant.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={occupant.avatarUrl} alt="" className={styles.avatar} />
        ) : (
          <span className={styles.avatar} aria-hidden="true">
            {label.charAt(0).toUpperCase() || "S"}
          </span>
        )}
        <span className={`${styles.dot} ${onBreak ? styles.dotBreak : styles.dotFocus}`} aria-hidden="true" />
      </span>
      <span className={styles.name}>{label}</span>
      <span className={styles.state}>
        {stateLabel} · {formatRoomTime(occupant.liveSeconds)}
      </span>
    </li>
  );
}

/** Lobby for a scoped study room: who is studying, and a way in. */
export function StudyRoomLobby({ scope, title, topic, canManage, onRename, onDelete }: StudyRoomLobbyProps) {
  const { user } = useAuth();
  const { start, pendingKey, error } = useStudyTogether();
  const scopeKey = studyRoomScopeKey(scope);
  const query = useMemo(
    () => (scope.kind === "server" ? { serverId: scope.serverId } : { conversationIds: [scope.conversationId] }),
    [scope],
  );
  const { rooms } = useStudyRoomOccupancy(query);
  const room = rooms.get(scopeKey);
  const occupants = room?.occupants ?? [];
  const count = Math.max(room?.count ?? 0, occupants.length);
  const inRoom = user ? occupants.some((o) => o.userId === user.id) : false;
  const pending = pendingKey === scopeKey;

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  const showMenu = Boolean(canManage && (onRename || onDelete));
  const buttonLabel = pending ? "Joining…" : inRoom ? "Return to room" : count === 0 ? "Start the room" : "Join room";

  return (
    <section className={styles.lobby} aria-label={`${title} study room`}>
      <div className={styles.scroll}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <h2 className={styles.title}>{title}</h2>
            {topic ? <p className={styles.topic} data-simple-text="secondary">{topic}</p> : null}
          </div>
          {showMenu ? (
            <div className={styles.menuWrap} ref={menuRef}>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="Room options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <MoreHorizontal size={18} />
              </button>
              {menuOpen ? (
                <div className={styles.menu} role="menu">
                  {onRename ? (
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={() => {
                        setMenuOpen(false);
                        onRename();
                      }}
                    >
                      <Pencil size={15} /> Rename
                    </button>
                  ) : null}
                  {onDelete ? (
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.menuItem} ${styles.menuDanger}`}
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete();
                      }}
                    >
                      <Trash2 size={15} /> Delete
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </header>

        <p className={styles.headline}>
          <Users size={16} aria-hidden="true" />
          {count > 0 ? `${count} studying` : "Nobody's here yet — start the room"}
        </p>

        {occupants.length > 0 ? (
          <ul className={styles.grid} aria-label="People studying">
            {occupants.map((o) => (
              <OccupantTile key={o.userId} occupant={o} />
            ))}
          </ul>
        ) : null}
        {count > occupants.length ? (
          <p className={styles.more}>+{count - occupants.length} more studying</p>
        ) : null}

        <p className={styles.explainer} data-simple-text="secondary">
          Rooms are silent co-working: your timer, everyone&apos;s progress, a quiet chat.
        </p>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <div className={styles.cta}>
        <button
          type="button"
          className={styles.join}
          disabled={pending}
          onClick={() => void start(scope)}
        >
          {buttonLabel}
        </button>
      </div>
    </section>
  );
}
