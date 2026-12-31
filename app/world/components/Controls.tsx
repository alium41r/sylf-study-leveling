import { Key } from "./kit";
import styles from "../world.module.css";

const CONTROLS: readonly [string[], string][] = [
  [["W", "A", "S", "D"], "Move"], [["Shift"], "Run"], [["Space"], "Jump, hold to glide"], [["Drag"], "Look around"],
  [["E"], "Interact"], [["T"], "Study at a desk"], [["F"], "Friends"], [["M"], "Map"], [["J"], "Book"], [["K"], "Market"], [["L"], "Locker"], [["P"], "Camera, once you have one"], [["Esc"], "Menu"],
  [["B"], "Build, on your island"], [["1", "7"], "Build slots"], [["C"], "All pieces"], [["R"], "Rotate"],
  [["X"], "Remove"], [["F"], "Frame, while building"], [["H"], "Hide interface"], [["Ctrl", "Z"], "Undo"],
];

export function Controls() {
  return (
    <dl className={styles.controls}>
      {CONTROLS.map(([keys, what]) => (
        <div key={what}>
          <dt>{what}</dt>
          <dd>{keys.map((key) => <Key key={key}>{key}</Key>)}</dd>
        </div>
      ))}
    </dl>
  );
}
