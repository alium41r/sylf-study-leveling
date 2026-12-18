"use client";
// "Sylvie can see": one quiet line above the ask bar. The first time there are windows she could see it asks once (Yes / No / Choose) and
// the answer is kept on this device; then it lists what she is shown, with Change to hide a window or stop sharing.
import { useState } from "react";
import { useSylvieCanvas } from "./SylvieCanvasProvider";
import styles from "./Sylvie.module.css";

export const STRIP_HEIGHT = 32;
const SHOWN = 3;

export function SeeStrip() {
  const session = useSylvieCanvas();
  const [menu, setMenu] = useState(false);
  if (!session) return null;
  const { share } = session;
  const shown = share.items.filter((item) => item.shared);
  let line: React.ReactNode = null;
  if (share.consent === null) {
    line = share.items.length ? <div className={styles.stripGroup} role="group" aria-label="Let Sylvie see your open windows?" data-testid="sylvie-consent">
      <span className={styles.stripText}>Let Sylvie see your open windows?</span>
      <button type="button" className={styles.stripButton} onClick={() => share.answer("yes")}>Yes</button>
      <button type="button" className={styles.stripButton} onClick={() => share.answer("no")}>No</button>
      <button type="button" className={styles.stripButton} onClick={() => { share.answer("yes"); setMenu(true); }}>Choose</button>
    </div> : null;
  } else if (share.consent === "no") {
    line = <span className={styles.stripText} data-testid="sylvie-sees-none">Sylvie can&apos;t see your windows</span>;
  } else if (share.items.length) {
    line = <div className={styles.stripGroup} data-testid="sylvie-sees">
      <span className={styles.stripText}>Sylvie can see:</span>
      {shown.length ? shown.slice(0, SHOWN).map((item) => <span key={item.window.id} className={styles.chip} title={item.label}>{item.label}</span>) : <span className={styles.stripText}>nothing</span>}
      {shown.length > SHOWN ? <span className={styles.stripText}>+{shown.length - SHOWN}</span> : null}
    </div>;
  }
  if (!line) return null;
  return (
    <div className={styles.strip} data-testid="sylvie-see-strip" style={{ minHeight: STRIP_HEIGHT - 4 }}>
      {line}
      {share.consent !== null && share.items.length ? <button type="button" className={styles.stripButton} aria-expanded={menu} onClick={() => setMenu((open) => !open)}>Change</button> : null}
      {menu ? <div className={styles.stripMenu} role="menu" aria-label="What Sylvie can see">
        {share.consent === "yes" ? <>
          {share.items.map((item) => <button key={item.window.id} type="button" role="menuitemcheckbox" aria-checked={item.shared} className={styles.stripItem} onClick={() => share.setShared(item.window.id, !item.shared)}>
            <span>{item.label}</span><span className={styles.stripText}>{item.shared ? "Sylvie can see this" : "Hidden from Sylvie"}</span></button>)}
          <button type="button" role="menuitem" className={styles.stripItem} onClick={() => { share.answer("no"); setMenu(false); }}>Stop letting Sylvie see windows</button>
        </> : <button type="button" role="menuitem" className={styles.stripItem} onClick={() => { share.answer("yes"); setMenu(false); }}>Let Sylvie see your open windows</button>}
      </div> : null}
    </div>
  );
}
