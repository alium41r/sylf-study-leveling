import { useState } from "react";
import { ScrollView, View } from "react-native";
import { IconButton, Plane, Row, Segmented, Sheet, Stack, Text, useDismiss, useTheme, useWindowClass } from "@sylf/design-system";
import { SceneTab } from "./SceneTab";
import { ClockTab } from "./ClockTab";
import { VibeTab } from "./VibeTab";
import { PresetsTab } from "./PresetsTab";

type StudioTab = "scene" | "clock" | "vibe" | "presets";

const TABS: { value: StudioTab; label: string }[] = [
  { value: "scene", label: "Scene" },
  { value: "clock", label: "Clock" },
  { value: "vibe", label: "Vibe" },
  { value: "presets", label: "Presets" },
];

export function AppearanceStudio({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { color, shape, space } = useTheme();
  const { width } = useWindowClass();
  const [tab, setTab] = useState<StudioTab>("scene");
  const desktopCard = width >= 900;

  useDismiss(open && desktopCard, onClose);

  const content = (
    <Stack gap="md" style={{ padding: space.lg }}>
      <Segmented<StudioTab>
        fit
        label="Appearance studio section"
        value={tab}
        options={TABS}
        onChange={setTab}
      />
      {tab === "scene" ? <SceneTab /> : null}
      {tab === "clock" ? <ClockTab /> : null}
      {tab === "vibe" ? <VibeTab /> : null}
      {tab === "presets" ? <PresetsTab /> : null}
    </Stack>
  );

  if (!desktopCard) {
    return (
      <Sheet open={open} onClose={onClose} title="Appearance Studio" transparentBackdrop width={440}>
        <ScrollView keyboardShouldPersistTaps="handled">{content}</ScrollView>
      </Sheet>
    );
  }

  if (!open) return null;

  return (
    <View
      testID="appearance-studio"
      style={{
        position: "absolute",
        top: 12,
        right: 12,
        bottom: 12,
        width: 392,
        zIndex: 32,
      }}
    >
      <Plane
        level="float"
        radius="xl"
        style={{
          flex: 1,
          borderRadius: shape.radius.xl,
          borderWidth: 1,
          borderColor: color.lineStrong,
          overflow: "hidden",
        }}
      >
        <Row
          justify="space-between"
          align="center"
          style={{
            paddingHorizontal: space.lg,
            paddingTop: space.md,
            paddingBottom: space.xs,
          }}
        >
          <Text variant="subheading" role="heading">
            Appearance Studio
          </Text>
          <IconButton icon="close" size="small" bare label="Close Appearance Studio" onPress={onClose} />
        </Row>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          {content}
        </ScrollView>
      </Plane>
    </View>
  );
}
