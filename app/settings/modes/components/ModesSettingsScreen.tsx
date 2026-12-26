"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Bell, Brain, Check, Clock, Coffee, Compass, Flag, Flame, Hourglass, Infinity as InfinityIcon, Moon, Repeat, RotateCcw, SlidersHorizontal, Sparkles, Target, Timer, Tv } from "lucide-react";
import { Button, IconButton, Slider } from "@/app/components/aloft/ui";
import { useSuperSimple } from "@/app/components/super-simple";
import { HubCard, HubPage, HubState } from "../../components/hub";
import { ModeDial } from "./ModeDial";
import { ModeRing } from "./ModeRing";
import { ModeTuneSheet } from "./ModeTuneSheet";
import { DEFAULT_MODES, STORAGE_KEY, formatMinutes, modePlan, restoreModes, serializeModes, type ModePlan, type ModeSetting, type StudyMode } from "./modes-model";
import { fitPlan, suggestMode, type FitPlan } from "./time-fit";
import styles from "./ModesSettingsScreen.module.css";

const MODE_ICONS: Record<string, ReactNode> = {
  freeflow: <InfinityIcon size={16} aria-hidden="true" />,
  pomodoro: <Clock size={16} aria-hidden="true" />,
  "5217": <RotateCcw size={16} aria-hidden="true" />,
  animedoro: <Tv size={16} aria-hidden="true" />,
  deepwork: <Brain size={16} aria-hidden="true" />,
  sprint: <Flame size={16} aria-hidden="true" />,
  flowtime: <Compass size={16} aria-hidden="true" />,
};

// One or two words per duration setting, keyed by setting key (the full label stays as the control's tooltip).
const SHORT: Record<string, { label: string; icon: ReactNode }> = {
  focusDuration: { label: "Focus", icon: <Target size={18} /> },
  workDuration: { label: "Focus", icon: <Target size={18} /> },
  sessionLength: { label: "Focus", icon: <Target size={18} /> },
  sprintDuration: { label: "Focus", icon: <Target size={18} /> },
  shortBreak: { label: "Break", icon: <Coffee size={18} /> },
  breakDuration: { label: "Break", icon: <Coffee size={18} /> },
  rewardBreak: { label: "Break", icon: <Coffee size={18} /> },
  breakLength: { label: "Break", icon: <Coffee size={18} /> },
  defaultBreak: { label: "Break", icon: <Coffee size={18} /> },
  restDuration: { label: "Rest", icon: <Coffee size={18} /> },
  longBreak: { label: "Long break", icon: <Moon size={18} /> },
  maxBreak: { label: "Max break", icon: <Moon size={18} /> },
  sessionsBeforeLong: { label: "Rounds", icon: <Repeat size={18} /> },
  cycles: { label: "Rounds", icon: <Repeat size={18} /> },
  totalSprints: { label: "Rounds", icon: <Repeat size={18} /> },
  reminderInterval: { label: "Check-in", icon: <Bell size={18} /> },
};

const FIT_DEFAULT = 45;
const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
// A clock that moves at most once a minute; 0 before hydration.
const subscribeMinute = (notify: () => void) => {
  const id = setInterval(notify, 60_000);
  return () => clearInterval(id);
};
const minuteSnapshot = () => Math.floor(Date.now() / 60_000) * 60_000;
const minuteServerSnapshot = () => 0;

export function ModesSettingsScreen() {
  const { simple } = useSuperSimple();
  const ready = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot);
  const now = useSyncExternalStore(subscribeMinute, minuteSnapshot, minuteServerSnapshot);
  const [modes, setModes] = useState<StudyMode[]>(() => {
    try {
      return restoreModes(typeof window === "undefined" ? null : localStorage.getItem(STORAGE_KEY));
    } catch {
      return DEFAULT_MODES;
    }
  });
  const [selectedId, setSelectedId] = useState(() => modes.find((mode) => mode.isActive)?.id ?? "pomodoro");
  const [available, setAvailable] = useState<number | null>(null);
  const [tuneOpen, setTuneOpen] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState(false);

  const plans = useMemo(() => new Map<string, ModePlan>(modes.map((mode) => [mode.id, modePlan(mode)])), [modes]);
  const fitPlans = useMemo(
    () =>
      modes.flatMap((mode): FitPlan[] => {
        const plan = plans.get(mode.id);
        return plan?.kind === "fixed" ? [{ id: mode.id, rounds: plan.rounds }] : [];
      }),
    [modes, plans]
  );
  const suggestion = available === null ? null : suggestMode(available, fitPlans);

  const save = (updated: StudyMode[], message: string) => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeModes(updated));
      setModes(updated);
      setNotice(message);
      setSaveError(false);
    } catch {
      setSaveError(true);
      setNotice("Couldn’t save on this device. Please try again.");
    }
  };
  const updateSetting = (key: string, value: boolean | number | string) =>
    save(
      modes.map((mode) => (mode.id === selectedId ? { ...mode, settings: mode.settings.map((setting) => (setting.key === key ? { ...setting, value } : setting)) } : mode)),
      "Settings saved"
    );
  const resetSelected = () =>
    save(
      modes.map((mode) => {
        const defaults = DEFAULT_MODES.find((item) => item.id === mode.id);
        return mode.id === selectedId && defaults ? { ...mode, settings: defaults.settings.map((setting) => ({ ...setting })) } : mode;
      }),
      "Defaults restored"
    );
  const previewFit = (minutes: number) => {
    setAvailable(minutes);
    const best = suggestMode(minutes, fitPlans);
    if (best) setSelectedId(best.id); // previews only: nothing is activated or edited
    setNotice("");
  };

  const active = modes.find((mode) => mode.isActive) ?? modes[1];
  const selected = modes.find((mode) => mode.id === selectedId) ?? active;
  const plan = plans.get(selected.id) ?? modePlan(selected);
  const ranges = selected.settings.filter((setting) => setting.type === "range");
  const fit = available !== null && plan.kind === "fixed" ? fitPlan(available, { id: selected.id, rounds: plan.rounds }) : null;
  const endsAt = ready && now > 0 && plan.kind === "fixed" ? new Date(now + plan.total * 60_000) : null;

  useEffect(() => {
    const rail = railRef.current;
    const tile = rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (rail && tile && typeof rail.scrollTo === "function") rail.scrollTo({ left: tile.offsetLeft - (rail.clientWidth - tile.offsetWidth) / 2, behavior: "smooth" });
  }, [selectedId]);

  const activate = () =>
    save(
      modes.map((mode) => ({ ...mode, isActive: mode.id === selected.id })),
      `${selected.name} is ready for your next session`
    );

  return (
    <HubPage title="Modes" action={<Link href="/timer" className={styles.timerLink}><Timer size={18} aria-hidden="true" /><span>Timer</span></Link>}>
      {!ready ? (
        <HubState loading title="Loading your modes…" />
      ) : (
        <div className={styles.layout}>
          <section className={styles.rail} aria-label="Choose a study mode">
            <div className={styles.railScroll} ref={railRef}>
              {modes.map((mode) => {
                const isSelected = mode.id === selected.id;
                const isBest = suggestion?.id === mode.id;
                const name = `${mode.name}${mode.isActive ? ", active" : ""}${isBest ? ", best fit" : ""}`;
                return (
                  <button key={mode.id} type="button" className={`${styles.tile} ${isSelected ? styles.tileOn : ""}`} aria-pressed={isSelected} aria-label={name} onClick={() => { setSelectedId(mode.id); setNotice(""); }}>
                    <span className={styles.glyph}>
                      <ModeRing plan={plans.get(mode.id) ?? modePlan(mode)} stroke={13} />
                      <span className={styles.glyphIcon}>{MODE_ICONS[mode.id]}</span>
                    </span>
                    <span className={styles.tileName}>{mode.name}</span>
                    {mode.isActive && <Check className={styles.badgeActive} size={13} aria-hidden="true" />}
                    {isBest && <Sparkles className={styles.badgeBest} size={13} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </section>

          <HubCard as="section" label={`${selected.name} settings`} className={styles.hero}>
            <div className={styles.heroHead}>
              <h2 className={styles.modeName}>{selected.name}</h2>
              {!simple && selected.settings.length > 0 && (
                <span className={styles.tuneButton}>
                  <IconButton label="Tune" icon={<SlidersHorizontal size={18} aria-hidden="true" />} onClick={() => setTuneOpen(true)} />
                </span>
              )}
            </div>
            <div className={styles.heroMain}>
            <ModeDial name={selected.name} plan={plan} />
            <div className={styles.facts} data-instrument>
              {plan.kind === "fixed" && (
                <span role="img" aria-label={`Total ${formatMinutes(plan.total)}`}>
                  <Hourglass size={16} aria-hidden="true" />
                  {formatMinutes(plan.total)}
                </span>
              )}
              {!simple && endsAt && (
                <span role="img" aria-label={`Finishes at ${endsAt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`}>
                  <Flag size={16} aria-hidden="true" />
                  {endsAt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                </span>
              )}
              {!simple && fit && (
                <span className={styles.fitChip} aria-live="polite">
                  {suggestion?.id === selected.id && <Sparkles size={13} aria-hidden="true" />}
                  {fit.rounds === 0 ? "No full round" : `${fit.rounds} ${fit.rounds === 1 ? "round" : "rounds"}`}
                </span>
              )}
            </div>
            {selected.isActive ? (
              <div className={styles.activeChip}>
                <Check size={18} aria-hidden="true" />
                Active
              </div>
            ) : (
              <Button variant="emphasis" className={styles.use} onClick={activate} aria-label={`Use ${selected.name}`}>
                Use
              </Button>
            )}
            <div className={`${styles.status} ${saveError ? styles.statusError : styles.statusQuiet}`} role="status" aria-live="polite">
              {notice}
            </div>
            </div>
          </HubCard>

          {!simple && (
            <HubCard as="div" className={styles.fitCard}>
              <Clock size={20} className={styles.fitIcon} aria-hidden="true" />
              <Slider label="I have" value={available ?? FIT_DEFAULT} min={15} max={240} step={5} format={formatMinutes} onPreview={previewFit} onCommit={() => {}} />
            </HubCard>
          )}

          {ranges.length > 0 && (
            <HubCard as="div" className={styles.controls}>
              {ranges.map((setting: ModeSetting) => {
                const short = SHORT[setting.key] ?? { label: setting.label, icon: <Clock size={18} /> };
                const min = setting.min ?? 0;
                const max = setting.max ?? 100;
                return (
                  <div className={styles.control} key={`${selected.id}-${setting.key}`} title={setting.label}>
                    <span className={styles.controlIcon} aria-hidden="true">{short.icon}</span>
                    <Slider
                      label={short.label}
                      value={Number(setting.value)}
                      min={min}
                      max={max}
                      step={1}
                      format={(value) => (setting.unit?.includes("min") ? `${value}m` : String(value))}
                      onPreview={(value) => updateSetting(setting.key, value)}
                      onCommit={() => {}}
                    />
                  </div>
                );
              })}
            </HubCard>
          )}
        </div>
      )}
      <ModeTuneSheet open={tuneOpen} mode={selected} onClose={() => setTuneOpen(false)} onChange={updateSetting} onReset={resetSelected} />
    </HubPage>
  );
}

export default ModesSettingsScreen;
