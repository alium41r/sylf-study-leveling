"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { Button, CardGroup } from "@/app/components/aloft/ui";
import { useWorldGoods } from "@/app/components/world/useWorldGoods";
import { WorldLock } from "@/app/components/world/WorldLock";
import { useAloftReducedMotion } from "@/app/components/celebration/reduced-motion";
import { useCelebrationStyle } from "@/app/components/celebration/preference";
import { useLevelUp } from "@/app/components/LevelUpProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import { CELEBRATION_STYLES } from "@/lib/celebration/styles";
import { CelebrationArt } from "./CelebrationArt";
import styles from "./CelebrationCard.module.css";

/** Which pair of level-up and rank-up sequences plays: per device, with both of the chosen pair one press away. */
export function CelebrationCard() {
  const [style, setStyle] = useCelebrationStyle();
  const { previewCelebration } = useLevelUp();
  const { simple } = useSuperSimple();
  const still = useAloftReducedMotion();
  const { owns } = useWorldGoods();
  // A sold animation that is not theirs can be looked at and played here, without becoming the chosen one.
  const [looking, setLooking] = useState<typeof style | null>(null);
  // Super Simple plays no celebrations, so it has nothing to choose.
  if (simple) return null;
  const shown = looking ?? style;
  const chosen = CELEBRATION_STYLES.find((option) => option.id === shown) ?? CELEBRATION_STYLES[0];
  const choose = (next: typeof style) => {
    if (next === "skybreak" && style !== "skybreak" && !owns("unlock:skybreak")) setLooking(next);
    else {
      setLooking(null);
      setStyle(next);
    }
  };
  return (
    <section className={styles.card} aria-labelledby="celebration-title">
      <h2 id="celebration-title" className={styles.title}>Level-up animation</h2>
      <CardGroup
        label="Level-up animation"
        value={shown}
        onChange={choose}
        className={styles.options}
        options={CELEBRATION_STYLES.map(({ id, name, detail }) => ({ value: id, label: name, detail }))}
        render={(option) => (
          <>
            <CelebrationArt style={option.value} className={styles.art} />
            <strong className={styles.name}>{option.label}</strong>
            <span>{option.detail}</span>
          </>
        )}
      />
      <div className={styles.actions}>
        <Button icon={<Play size={15} aria-hidden="true" />} onClick={() => previewCelebration(shown, "level")}>Play level up</Button>
        <Button icon={<Play size={15} aria-hidden="true" />} onClick={() => previewCelebration(shown, "rank")}>Play rank up</Button>
        <p className={styles.note}>{still ? "Motion is reduced, so a still version plays instead." : `${chosen.level} for levels, ${chosen.rank} for ranks`}</p>
      </div>
      {looking ? <WorldLock sku="unlock:skybreak" /> : null}
    </section>
  );
}
