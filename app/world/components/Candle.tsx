"use client";

import { useState } from "react";
import { Flame } from "lucide-react";
import { Button, ProgressBar } from "@/app/components/aloft/ui";
import type { WorldEngine } from "@/lib/world/contracts";
import { CANDLE } from "@/lib/world/market/goods";
import { useWorld } from "../useWorld";
import { useAction } from "./story";
import styles from "../story.module.css";

/** Tells the rest of Sylf that what a person holds has changed. */
export const goodsChanged = () => window.dispatchEvent(new Event("sylf:world-goods"));

/** The candle that is burning, or the button that lights one from the stock. */
export function Candle({ engine }: { engine: WorldEngine }) {
  const stock = useWorld(engine, (s) => s.story.stock?.["good:candle"] ?? 0);
  const candle = useWorld(engine, (s) => s.story.candle ?? null);
  const action = useAction();
  const [now] = useState(() => Date.now());
  const burning = candle && Date.parse(candle.endsAt) > now ? candle : null;
  const light = async () => {
    if (await action.run("light", () => engine.lightCandle())) goodsChanged();
  };
  if (burning) {
    const until = new Date(burning.endsAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    return (
      <div className={styles.candle} role="status">
        <p><Flame size={15} aria-hidden="true" /> A candle is burning until {until}.</p>
        <ProgressBar label={`${burning.minutes} of ${CANDLE.maxMinutes} minutes counted`} value={burning.minutes / CANDLE.maxMinutes} />
      </div>
    );
  }
  if (!stock) return null;
  return (
    <>
      <Button disabled={action.pending !== null} onClick={light} icon={<Flame size={15} aria-hidden="true" />}>{action.pending ? "Lighting…" : "Light a candle"}</Button>
      {action.errorFor("light") ? <p className={styles.error} role="alert">{action.errorFor("light")}</p> : null}
    </>
  );
}
