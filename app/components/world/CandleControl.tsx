"use client";

/** A candle beside the timer: light one, then watch what it has counted. Shows nothing to someone who has none. */
import { Flame } from "lucide-react";
import { useEffect, useState } from "react";
import { CANDLE } from "@/lib/world/market/goods";
import { lightCandle, useWorldGoods } from "./useWorldGoods";
import styles from "./desk.module.css";

function left(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60000));
  return minutes >= 90 ? `${Math.round(minutes / 60)} h left` : `${minutes} min left`;
}

export function CandleControl() {
  const { candle, stock } = useWorldGoods();
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ends = candle ? Date.parse(candle.endsAt) : 0;
  const lit = candle !== null && ends > now;

  useEffect(() => {
    if (!candle) return;
    const update = () => setNow(Date.now());
    const first = setTimeout(update, 0);
    const timer = setInterval(update, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [candle]);

  const count = stock["good:candle"];
  if (!lit && count < 1) return null;

  const light = async () => {
    setBusy(true);
    setProblem(await lightCandle());
    setBusy(false);
  };

  return (
    <div className={styles.candle}>
      {lit ? (
        <p className={styles.lit} role="status" aria-label="Keeper's candle is burning">
          <Flame size={16} aria-hidden="true" className={styles.flame} />
          <span>
            {Math.min(candle.minutes, CANDLE.maxMinutes)} of {CANDLE.maxMinutes} min counted · {left(ends - now)}
          </span>
        </p>
      ) : (
        <button type="button" className={styles.light} onClick={() => void light()} disabled={busy}>
          <Flame size={16} aria-hidden="true" />
          <span>Light a candle ({count} left)</span>
        </button>
      )}
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
