"use client";

import { useCallback, useEffect, useState } from "react";
import { Brain, HeartPulse, Plus, Shield, Sparkles, Target, Zap, type LucideIcon } from "lucide-react";
import { SylphIcon } from "@/app/components/icons";
import { useAuth } from "@/app/components/AuthProvider";
import { Segmented } from "@/app/components/aloft/ui";
import { invalidateClientCaches } from "@/lib/client-data-cache";
import { HubCard, HubSheet, HubState } from "../../components/hub";
import styles from "./Stats.module.css";

interface CognitiveAbility {
  key: string;
  label: string;
  description: string;
  perkName: string;
  perkLadder: string;
  value: number;
  tier: number;
  maxTier: number;
  nextTierAt: number | null;
  investable: boolean;
  costSp: number;
  costSylph: number;
}

interface CognitiveState {
  skillPoints: number;
  sylph: number;
  cap: number;
  abilities: CognitiveAbility[];
}

const AXIS_ICONS: Record<string, LucideIcon> = {
  endurance: HeartPulse,
  tenacity: Shield,
  velocity: Zap,
  discipline: Target,
  synthesis: Brain,
};

async function readAttributes(): Promise<CognitiveState> {
  const res = await fetch("/api/cognitive-stats/invest", {
    credentials: "include",
  });
  if (!res.ok) throw new Error("Unavailable");
  return res.json();
}

/** Radar of the abilities. The outer ring is the next round step above the highest value, so low values stay readable. */
function Radar({ abilities }: { abilities: CognitiveAbility[] }) {
  const n = abilities.length;
  const top = Math.max(...abilities.map((a) => a.value), 0);
  const outer = Math.min(100, Math.max(20, Math.ceil((top + 1) / 20) * 20));
  const R = 32;
  const angle = (i: number) => (i / n) * Math.PI * 2 - Math.PI / 2;
  const at = (i: number, radius: number) => ({ x: 50 + radius * Math.cos(angle(i)), y: 50 + radius * Math.sin(angle(i)) });
  const poly = (radius: (i: number) => number) =>
    abilities
      .map((_, i) => {
        const p = at(i, radius(i));
        return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
      })
      .join(" ");
  return (
    <span className={styles.radarBox}>
      <svg viewBox="0 0 100 100" className={styles.radar} aria-hidden="true" focusable="false">
        <polygon className={styles.radarGrid} points={poly(() => R)} />
        <polygon className={styles.radarGrid} points={poly(() => R / 2)} />
        {abilities.map((_, i) => {
          const p = at(i, R);
          return <line key={i} className={styles.radarGrid} x1={50} y1={50} x2={p.x} y2={p.y} />;
        })}
        <polygon className={styles.radarShape} points={poly((i) => (Math.min(outer, Math.max(abilities[i].value, 1)) / outer) * R)} />
      </svg>
      {abilities.map((a, i) => {
        const p = at(i, 43);
        const Icon = AXIS_ICONS[a.key] ?? Sparkles;
        return (
          <span key={a.key} className={styles.axisIcon} style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-hidden="true">
            <Icon size={16} />
          </span>
        );
      })}
    </span>
  );
}

function AttributeEditor({
  state,
  busyStat,
  feedback,
  currency,
  setCurrency,
  invest,
}: {
  state: CognitiveState;
  busyStat: string | null;
  feedback: string | null;
  currency: "sp" | "sylph";
  setCurrency: (currency: "sp" | "sylph") => void;
  invest: (key: string) => void;
}) {
  return (
    <div className={styles.attributesBody}>
      <div className={styles.attributeToolbar}>
        <Segmented
          label="Investment currency"
          value={currency}
          onChange={(value) => {
            if (busyStat === null) setCurrency(value);
          }}
          options={[
            { value: "sp", label: `${state.skillPoints} SP` },
            { value: "sylph", label: `${state.sylph} Sylph`, icon: <SylphIcon size={13} className="shrink-0" /> },
          ]}
        />
        <span className={styles.capChip} title={`Current cap: ${state.cap}/100`}>
          Cap {state.cap}
        </span>
      </div>
      {feedback && (
        <p role="status" className={styles.feedback}>
          {feedback}
        </p>
      )}
      <div className={styles.attributesList}>
        {state.abilities.map((a) => {
          const cost = currency === "sp" ? a.costSp : a.costSylph;
          const affordable = (currency === "sp" ? state.skillPoints : state.sylph) >= cost;
          const unit = currency === "sp" ? "SP" : "Sylph";
          return (
            <div key={a.key} className={styles.attribute}>
              <div className={styles.attributeTitle}>
                <h3>{a.label}</h3>
                <span>
                  {a.value}
                  <small>/100</small>
                </span>
              </div>
              <div className={styles.track} aria-hidden="true">
                <span style={{ width: `${Math.min(100, a.value)}%` }} />
              </div>
              <p className={styles.perk}>
                <strong>{a.perkName}</strong>
                <span aria-label={`Tier ${a.tier} of ${a.maxTier}`}>
                  {Array.from({ length: a.maxTier }, (_, i) => (
                    <i key={i} className={i < a.tier ? styles.pipOn : ""} />
                  ))}
                </span>
              </p>
              <p className={styles.ladder}>{a.perkLadder}</p>
              {a.investable ? (
                <button
                  type="button"
                  className={styles.invest}
                  onClick={() => invest(a.key)}
                  disabled={busyStat !== null || !affordable}
                  aria-label={`Invest in ${a.label} with ${unit}`}
                  title={!affordable ? `You need ${cost} ${unit}` : a.nextTierAt ? `Next tier at ${a.nextTierAt}` : "Maximum perk tier"}
                >
                  <Plus size={14} aria-hidden="true" />
                  {busyStat === a.key ? "…" : `5 · ${cost} ${unit}`}
                </button>
              ) : (
                <span className={styles.capChip}>{a.value >= 100 ? "Max" : `Cap ${state.cap}`}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CognitiveAttributes() {
  const { refreshStats } = useAuth();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<CognitiveState | null>(null);
  const [currency, setCurrency] = useState<"sp" | "sylph">("sylph");
  const [busyStat, setBusyStat] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await readAttributes());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);
  useEffect(() => {
    let active = true;
    readAttributes()
      .then((snapshot) => {
        if (active) setState(snapshot);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const invest = async (key: string) => {
    if (!state || busyStat) return;
    setBusyStat(key);
    setFeedback(null);
    try {
      const res = await fetch("/api/cognitive-stats/invest", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stat: key, currency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Investment failed. Try again.");
      setFeedback(
        `${data.ability?.label ?? "Attribute"} increased to ${data.ability?.value}. +${data.amount} points · ${data.cost} ${currency === "sp" ? "SP" : "Sylph"} spent.`
      );
      invalidateClientCaches(["/api/user/stats", "/api/user/detailed-stats", "/api/skill-tree"]);
      await Promise.all([load(), refreshStats()]);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Connection lost. Try again.");
    } finally {
      setBusyStat(null);
    }
  };

  const summary = state ? state.abilities.map((a) => `${a.label} ${a.value}`).join(", ") : "";
  return (
    <>
      <HubCard span={2} title="Attributes" label="Cognitive attributes" onClick={() => setOpen(true)}>
        <span className={styles.radarTile}>
          {state ? <Radar abilities={state.abilities} /> : <Brain size={40} aria-hidden="true" className={styles.radarIdle} />}
          {state && (
            <span className={styles.balances}>
              <span>{state.skillPoints} SP</span>
              <span>
                <SylphIcon size={12} className="shrink-0" />
                {state.sylph}
              </span>
            </span>
          )}
          {state && <span className={styles.srOnly}>{summary}</span>}
        </span>
      </HubCard>
      <HubSheet open={open} onClose={() => setOpen(false)} title="Attributes">
        {loadError ? (
          <HubState
            title="Attributes unavailable"
            onRetry={() => {
              void load();
            }}
          >
            Your progress is safe. Please try again.
          </HubState>
        ) : !state ? (
          <HubState loading title="Loading attributes…" />
        ) : (
          <AttributeEditor
            state={state}
            busyStat={busyStat}
            feedback={feedback}
            currency={currency}
            setCurrency={setCurrency}
            invest={(key) => {
              void invest(key);
            }}
          />
        )}
      </HubSheet>
    </>
  );
}
