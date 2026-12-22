import { Check } from "lucide-react";
import { Tip } from "./Tip";
import styles from "./kit.module.css";

/** A colour or material to choose. The colour is authored art; the choice is shown by a ring and a tick. */
export function Swatch({ color, label, selected, onClick }: { color: string; label: string; selected: boolean; onClick: () => void }) {
  return (
    <Tip label={label}>
      <button type="button" className={styles.swatch} aria-label={label} aria-pressed={selected} onClick={onClick}>
        <span style={{ background: color }} />
        {selected ? <Check size={11} aria-hidden="true" /> : null}
      </button>
    </Tip>
  );
}
