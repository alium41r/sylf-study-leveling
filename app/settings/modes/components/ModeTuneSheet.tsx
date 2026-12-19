import { RotateCcw } from "lucide-react";
import { Button, Segmented, Toggle } from "@/app/components/aloft/ui";
import { HubSheet } from "../../components/hub";
import type { ModeSetting, StudyMode } from "./modes-model";
import styles from "./ModesSettingsScreen.module.css";

const SHORT: Record<string, string> = {
  autoStartBreaks: "Auto breaks",
  autoStartFocus: "Auto focus",
  autoStartRests: "Auto rests",
  autoStartSprints: "Auto sprints",
  autoFullscreen: "Fullscreen",
  autoScaleBreak: "Adaptive breaks",
  endChime: "Chime",
  intensity: "Intensity",
};

/** Secondary preferences (toggles and selects) plus reset. Duration sliders stay on the page. */
export function ModeTuneSheet({
  open,
  mode,
  onClose,
  onChange,
  onReset,
}: {
  open: boolean;
  mode: StudyMode;
  onClose: () => void;
  onChange: (key: string, value: boolean | number | string) => void;
  onReset: () => void;
}) {
  const preferences = mode.settings.filter((setting: ModeSetting) => setting.type !== "range");
  return (
    <HubSheet
      open={open}
      onClose={onClose}
      title={mode.name}
      footer={
        <Button icon={<RotateCcw size={16} aria-hidden="true" />} onClick={onReset} aria-label={`Reset ${mode.name} to defaults`}>
          Reset
        </Button>
      }
    >
      <div className={styles.tune}>
        <p className={styles.tuneLine}>{mode.description}</p>
        {preferences.map((setting) =>
          setting.type === "toggle" ? (
            <div className={styles.pref} key={setting.key}>
              <span>{SHORT[setting.key] ?? setting.label}</span>
              <Toggle label={SHORT[setting.key] ?? setting.label} value={Boolean(setting.value)} onChange={(value) => onChange(setting.key, value)} />
            </div>
          ) : (
            <div className={styles.prefStack} key={setting.key}>
              <span>{SHORT[setting.key] ?? setting.label}</span>
              <Segmented
                label={SHORT[setting.key] ?? setting.label}
                value={String(setting.value)}
                options={(setting.options ?? []).map((option) => ({ value: option, label: option }))}
                onChange={(value) => onChange(setting.key, value)}
              />
            </div>
          )
        )}
      </div>
    </HubSheet>
  );
}
