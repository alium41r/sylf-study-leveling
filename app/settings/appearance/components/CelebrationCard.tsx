"use client";

import { Play } from "lucide-react";
import { Button, CardGroup } from "@/app/components/aloft/ui";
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
  // Super Simple plays no celebrations, so it has nothing to choose.
  if (simple) return null;
  const chosen = CELEBRATION_STYLES.find((option) => option.id === style) ?? CELEBRATION_STYLES[0];
  return (
    <section className={styles.card} aria-labelledby="celebration-title">
      <h2 id="celebration-title" className={styles.title}>Level-up animation</h2>
      <CardGroup
        label="Level-up animation"
        value={style}
        onChange={setStyle}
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
        <Button icon={<Play size={15} aria-hidden="true" />} onClick={() => previewCelebration(style, "level")}>Play level up</Button>
        <Button icon={<Play size={15} aria-hidden="true" />} onClick={() => previewCelebration(style, "rank")}>Play rank up</Button>
        <p className={styles.note}>{still ? "Motion is reduced, so a still version plays instead." : `${chosen.level} for levels, ${chosen.rank} for ranks`}</p>
      </div>
    </section>
  );
}
