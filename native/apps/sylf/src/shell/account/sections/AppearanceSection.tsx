// Appearance: immediate mode toggle, Aloft theme preset selector, accessibility basics, and full Theme Studio entry.
import { useEffect, useState } from "react";
import { View } from "react-native";
import {
  Divider,
  Marker,
  PRESET_ORDER,
  Press,
  Segmented,
  Slider,
  TEXT_SCALE_RANGE,
  THEME_PRESETS,
  Text,
  ThemeScope,
  Toggle,
  themeName,
  useAppearance,
  useAppearanceStore,
  useControlHeight,
  useTheme,
  type PresetId,
} from "@sylf/design-system";
import { AccountSection, SettingsGroup, SettingsRow } from "./Section";

function PresetOption({ id, selected, onSelect }: { id: PresetId; selected: boolean; onSelect: () => void }) {
  const outer = useTheme();
  const controlHeight = useControlHeight();
  const preset = THEME_PRESETS[id];
  return (
    <ThemeScope axes={preset.axes}>
      <PresetTile
        id={id}
        name={preset.name}
        selected={selected}
        outerBorder={outer.color.accent.fill}
        outerLine={outer.color.lineStrong}
        outerSpace={outer.space}
        controlHeight={controlHeight}
        radius={outer.shape.radius.md}
        onSelect={onSelect}
      />
    </ThemeScope>
  );
}

function PresetTile({
  id,
  name,
  selected,
  outerBorder,
  outerLine,
  outerSpace,
  controlHeight,
  radius,
  onSelect,
}: {
  id: PresetId;
  name: string;
  selected: boolean;
  outerBorder: string;
  outerLine: string;
  outerSpace: ReturnType<typeof useTheme>["space"];
  controlHeight: number;
  radius: number;
  onSelect: () => void;
}) {
  const scoped = useTheme();
  return (
    <Press
      role="radio"
      checked={selected}
      label={name}
      testID={`account-theme-${id}`}
      onPress={onSelect}
      height={controlHeight}
      radius={radius}
      bodyStyle={{
        paddingVertical: outerSpace.xs,
        paddingHorizontal: outerSpace.sm + 2,
        borderRadius: radius,
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected ? outerBorder : outerLine,
        backgroundColor: scoped.color.ground,
        flexDirection: "row",
        alignItems: "center",
        gap: outerSpace.xs + 2,
      }}
    >
      <View
        style={{
          width: 14,
          height: 14,
          borderRadius: scoped.shape.radius.xs,
          backgroundColor: scoped.color.accent.fill,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected ? <Marker scale={0.75} color={scoped.color.accent.on} /> : null}
      </View>
      <Text variant="label" style={{ color: scoped.color.ink }} numberOfLines={1}>
        {name}
      </Text>
    </Press>
  );
}

export function AppearanceSection({ onOpen }: { onOpen: () => void }) {
  const { space } = useTheme();
  const { preference } = useAppearance();
  const store = useAppearanceStore();
  const [draftScale, setDraftScale] = useState<number | null>(null);

  useEffect(() => {
    setDraftScale(null);
  }, [preference.access.textScale]);

  return (
    <AccountSection title="Appearance" testID="account-section-appearance">
      <SettingsGroup label="Theme">
        <View style={{ paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.md }}>
          <Segmented<"system" | "light" | "dark">
            label="Mode"
            fit
            value={preference.mode}
            onChange={(mode) => store.setMode(mode)}
            options={[
              { value: "system", label: "Auto", icon: "auto" },
              { value: "light", label: "Day", icon: "sun" },
              { value: "dark", label: "Night", icon: "moon" },
            ]}
          />
        </View>
        <View style={{ paddingHorizontal: space.md }}>
          <Divider />
        </View>
        <View style={{ paddingHorizontal: space.md, paddingVertical: space.md }}>
          <View role="radiogroup" aria-label="Theme presets" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs + 2 }}>
            {PRESET_ORDER.map((id) => (
              <PresetOption
                key={id}
                id={id}
                selected={preference.themeId === id}
                onSelect={() => store.selectTheme(id)}
              />
            ))}
          </View>
        </View>
        <View style={{ paddingHorizontal: space.md }}>
          <Divider />
        </View>
        <SettingsRow
          icon="sliders"
          iconTone="accent"
          title="Theme studio"
          value={themeName(preference)}
          testID="account-open-studio"
          onPress={onOpen}
        />
      </SettingsGroup>

      <SettingsGroup label="Accessibility">
        <SettingsRow
          icon="motion"
          title="Reduce motion"
          trailing={
            <Toggle
              label="Reduce motion"
              value={preference.access.motion === "reduced"}
              onChange={(reduced) => store.setAccess({ motion: reduced ? "reduced" : "system" })}
            />
          }
          divider
        />
        <SettingsRow
          icon="eye"
          title="Higher contrast"
          trailing={
            <Toggle
              label="Higher contrast"
              value={preference.access.contrast === "more"}
              onChange={(more) => store.setAccess({ contrast: more ? "more" : "system" })}
            />
          }
          divider
        />
        <SettingsRow
          icon="layers"
          title="Reduce transparency"
          trailing={
            <Toggle
              label="Reduce transparency"
              hint="Glass becomes solid and stops blurring what is behind it"
              value={preference.access.transparency === "reduced"}
              onChange={(reduced) => store.setAccess({ transparency: reduced ? "reduced" : "system" })}
            />
          }
          divider
        />
        <View style={{ paddingHorizontal: space.md, paddingVertical: space.md }}>
          <Slider
            label="Text size"
            value={draftScale ?? preference.access.textScale}
            min={TEXT_SCALE_RANGE.min}
            max={TEXT_SCALE_RANGE.max}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(textScale) => setDraftScale(textScale)}
            onCommit={(textScale) => {
              setDraftScale(null);
              store.setAccess({ textScale });
            }}
          />
        </View>
      </SettingsGroup>
    </AccountSection>
  );
}
