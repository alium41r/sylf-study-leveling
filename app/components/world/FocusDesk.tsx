"use client";

/**
 * The corner beside the Focus timer for what was bought in the Market: the desk companion and the candle. Renders nothing
 * visible to someone who owns neither, and stays out of the dragged timer's way.
 */
import { useWorldGoods } from "./useWorldGoods";
import { CandleControl } from "./CandleControl";
import { DeskPet, type DeskPetMood } from "./DeskPet";
import { useDeskPetOn } from "./useDeskPetOn";
import styles from "./desk.module.css";

export function FocusDesk({ mood, lowPower }: { mood: DeskPetMood; lowPower: boolean }) {
  const { owns, candle, stock } = useWorldGoods();
  const petOn = useDeskPetOn();
  if (!(petOn && owns("good:desk-pet")) && !candle && !stock["good:candle"]) return null;
  return (
    <div className={styles.desk} data-timer-obstacle="desk">
      <DeskPet mood={mood} lowPower={lowPower} />
      <CandleControl />
    </div>
  );
}
