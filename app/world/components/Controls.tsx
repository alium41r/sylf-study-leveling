import styles from "../world.module.css";

const CONTROLS: readonly [string, string][] = [
  ["W A S D", "Move"], ["Shift", "Run"], ["Space", "Jump, hold to glide"], ["Drag", "Look around"],
  ["E", "Interact"], ["M", "Map"], ["J", "Journal"], ["B", "Build, on your island"], ["Esc", "Menu"],
  ["R", "Rotate piece"], ["X", "Remove tool"], ["Ctrl Z", "Undo"], ["F", "Frame"],
];

export function Controls() {
  return (
    <dl className={styles.controls}>
      {CONTROLS.map(([key, what]) => (
        <div key={key}>
          <dt><kbd>{key}</kbd></dt>
          <dd>{what}</dd>
        </div>
      ))}
    </dl>
  );
}
