import { useState } from "react";
import LevelUpOverlay from "@/app/components/LevelUpOverlay";
import { CelebrationCard } from "@/app/settings/appearance/components/CelebrationCard";
import type { CelebrationKind, CelebrationStyle } from "@/lib/celebration/styles";
import { rankForLevel } from "@/lib/game-engine";

const COLORS = ["#6E5BE6", "#22c55e", "#f59e0b", "#3b82f6", null];
const sessions = Array.from({ length: 24 }, (_, i) => ({ id: i, durationSeconds: 900 + ((i * 977) % 4200), subjectColor: COLORS[i % 5] }));
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => (String(input instanceof Request ? input.url : input).includes("/api/sessions") ? Response.json({ sessions, nextCursor: null }) : realFetch(input, init));

/** Runs the overlay's clock forward in small steps and stops it at one moment, then says so on the page. */
function holdAt(moment: number) {
  const real = window.requestAnimationFrame.bind(window);
  let now = 1000;
  const channel = new MessageChannel();
  const waiting: FrameRequestCallback[] = [];
  channel.port1.onmessage = () => waiting.splice(0).forEach((run) => run(now));
  window.requestAnimationFrame = (run) => {
    if (now - 1000 >= moment * 1000) {
      if (!document.getElementById("held")) {
        const held = document.createElement("output");
        held.id = "held";
        held.textContent = "held";
        held.style.cssText = "position:fixed;left:2px;bottom:0;font:9px sans-serif;z-index:2147483647;color:#888";
        document.body.append(held);
      }
      return real(() => run(now));
    }
    now = Math.min(now + 25, 1000 + moment * 1000);
    waiting.push(run);
    channel.port2.postMessage(0);
    return 0;
  };
}

const card = { background: "var(--surface-1)", border: "1px solid var(--aloft-border-color)", borderRadius: "var(--aloft-radius-lg)", padding: 18 } as const;

/** Looks enough like a Sylf page to judge the sequences that move one: a rail, a heading, cards, a scrolled list and a form field. */
export function Play({ query }: { query: URLSearchParams }) {
  const [open, setOpen] = useState(() => {
    if (query.has("at")) holdAt(Number(query.get("at")));
    return true;
  });
  const level = Number(query.get("level") ?? 26);
  const kind = (query.get("kind") ?? "level") as CelebrationKind;
  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--aloft-ground)", color: "var(--text-primary)", fontFamily: "var(--aloft-font-interface)" }}>
      <nav hidden={window.innerWidth < 600} style={{ display: window.innerWidth < 600 ? "none" : undefined, position: "sticky", top: 0, width: 190, height: "100vh", padding: 18, boxSizing: "border-box", borderRight: "1px solid var(--aloft-line)", flex: "none" }}>
        {["Dashboard", "Timer", "Objectives", "Calendar", "Social", "Sylvie"].map((name, i) => <p key={name} style={{ margin: "0 0 8px", padding: "10px 12px", borderRadius: 10, background: i === 0 ? "var(--aloft-accent-wash)" : undefined }}>{name}</p>)}
      </nav>
      <main style={{ flex: 1, padding: 28, minWidth: 0 }}>
        <h1 style={{ margin: "0 0 18px", fontFamily: "var(--aloft-font-voice)", fontWeight: 500, fontSize: 36 }}>Dashboard</h1>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14 }}>
          {["Focus today", "Streak", "Sylph", "Level"].map((name, i) => <section key={name} style={card}><small style={{ color: "var(--text-secondary)" }}>{name}</small><div style={{ fontSize: 30, fontFamily: "var(--aloft-font-voice)" }}>{["2h 40m", "12 days", "1,480", String(level)][i]}</div></section>)}
          <section style={{ ...card, gridColumn: window.innerWidth < 600 ? undefined : "span 2" }}><b>Today</b>{["Integration by parts", "Read chapter 4", "Organic mechanisms", "Past paper 42"].map((name) => <p key={name} style={{ margin: "12px 0 0", paddingTop: 12, borderTop: "1px solid var(--aloft-line)" }}>{name}</p>)}</section>
          <section style={{ ...card, gridColumn: window.innerWidth < 600 ? undefined : "span 2" }}><b>This week</b><div style={{ display: "flex", gap: 8, alignItems: "end", height: 150, marginTop: 14 }}>{[40, 75, 55, 90, 30, 65, 82].map((h, i) => <i key={i} style={{ flex: 1, height: `${h}%`, background: "var(--aloft-accent)", borderRadius: 6 }} />)}</div></section>
          <section style={card}><input defaultValue="A typed search" style={{ width: "100%", boxSizing: "border-box", padding: 10 }} /><button type="button" onClick={() => setOpen(true)} style={{ marginTop: 12 }}>Play again</button></section>
          <section ref={(list) => { if (list) list.scrollTop = 90; }} style={{ ...card, height: 110, overflow: "auto" }}>{Array.from({ length: 14 }, (_, i) => <p key={i}>Row {i + 1}</p>)}</section>
        </div>
      </main>
      {query.has("card") ? <div style={{ position: "fixed", inset: 0, overflow: "auto", padding: "5vw", background: "var(--aloft-ground)" }}><CelebrationCard /></div> : null}
      <LevelUpOverlay show={open && !query.has("card")} newLevel={level} previousLevel={level - 1} newRank={query.get("rank") ?? rankForLevel(level)} previousRank={rankForLevel(level - 1)} didRankUp={kind === "rank"} xpGained={240} celebration={(query.get("play") ?? "starfall") as CelebrationStyle} onClose={() => setOpen(false)} />
    </div>
  );
}
