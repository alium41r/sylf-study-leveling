"use client";

import { useEffect, useState } from "react";
import { Button } from "@/app/components/aloft/ui";
import { clock, studySeconds, type CompanionInfo, type CompanyStatus } from "@/lib/world/company/types";
import { ISLAND_NAMES, type WorldEngine } from "@/lib/world/contracts";
import { useWorld } from "../useWorld";
import { Sheet } from "./kit";
import styles from "../world.module.css";

const NOBODY: readonly CompanionInfo[] = [];

/** What a friend is doing, in a few words. */
export function doing({ study, seated, island }: CompanionInfo, now: number): string {
  const place = island === "home" ? "their own island" : ISLAND_NAMES[island];
  if (!study) return seated ? `Sitting on ${place}` : `On ${place}`;
  const time = clock(studySeconds(study, now));
  if (study.phase === "break") return `On a break, ${time} studied`;
  return study.paused ? `Paused at ${time}` : `Studying, ${time}`;
}

export function FriendsPanel({ engine, status, onClose }: { engine: WorldEngine; status: CompanyStatus; onClose: () => void }) {
  const friends = useWorld(engine, (s) => s.friends ?? NOBODY);
  const [now, setNow] = useState(Date.now);
  const counting = friends.some(({ study }) => study && !study.paused);
  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [counting]);

  return (
    <Sheet title="Friends here" side="right" onClose={onClose}>
      {friends.length ? (
        <ul className={styles.versions}>
          {friends.map((friend) => (
            <li key={friend.id}>
              <span>
                <strong>{friend.name}</strong>
                <small data-instrument>{doing(friend, now)}</small>
              </span>
              {friend.island === "home" ? null : (
                <Button size="small" aria-label={`Go to ${friend.name}`} onClick={() => { onClose(); engine.visit(friend.id); }}>Go to</Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>{status === "connected" ? "None of your friends are in Sylf World right now." : status === "off" ? "Friends cannot be shown just now." : "Looking for your friends"}</p>
      )}
      <p className={styles.muted}>Friends you have added in Social appear here and in the world while they are in it. Your privacy settings decide who sees you.</p>
    </Sheet>
  );
}
