import { useState } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Button, Divider, IconButton, Press, Row, Slider, Stack, Text, useTheme } from "@sylf/design-system";
import { BUILTIN_SCENES } from "../scenes/catalog";
import { scenePhotoSource } from "../scenes/photos";
import { focusPreferencesStore, useFocusPreferences } from "../preferences";
import { useFocusBackground } from "../useFocusBackground";
import { CustomUploadDialog } from "./CustomUploadDialog";

function SceneCard({
  title,
  selected,
  onPress,
  preview,
  onDelete,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
  preview: React.ReactNode;
  onDelete?: () => void;
}) {
  const { color, shape, space } = useTheme();
  return (
    <View style={{ width: "48%" }}>
      <Press
        label={title}
        selected={selected}
        onPress={onPress}
        radius={shape.radius.md}
        bodyStyle={{
          borderRadius: shape.radius.md,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? color.accent.ink : color.line,
          backgroundColor: color.sunken,
          overflow: "hidden",
        }}
      >
        <View style={{ height: 68, width: "100%", overflow: "hidden", backgroundColor: color.ground }}>
          {preview}
        </View>
        <Row justify="space-between" align="center" style={{ paddingHorizontal: space.sm, paddingVertical: space.xs + 2 }}>
          <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: selected ? "600" : "400" }}>
            {title}
          </Text>
          {onDelete ? (
            <IconButton icon="trash" size="small" bare label={`Delete ${title}`} onPress={onDelete} />
          ) : null}
        </Row>
      </Press>
    </View>
  );
}

export function SceneTab() {
  const { color, space } = useTheme();
  const { backdrop } = useFocusPreferences();
  const {
    flatOfficial,
    userLibrary,
    selectClassic,
    selectScene,
    selectOfficial,
    selectCustom,
    deleteCustom,
  } = useFocusBackground();
  const [uploadOpen, setUploadOpen] = useState(false);

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Text variant="label">Background</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          <SceneCard
            title="Aloft ground"
            selected={backdrop.source === "classic"}
            onPress={() => void selectClassic()}
            preview={<View style={{ flex: 1, backgroundColor: color.ground }} />}
          />

          {BUILTIN_SCENES.map((scene) => {
            const photoSource = scene.kind === "photo" ? (scene.photoSource ?? scenePhotoSource(scene.id)) : undefined;
            return (
            <SceneCard
              key={scene.id}
              title={scene.title}
              selected={backdrop.source === "scene" && backdrop.id === scene.id}
              onPress={() => selectScene(scene.id)}
              preview={
                scene.kind === "photo" && photoSource ? (
                  <Image source={photoSource} contentFit="cover" style={{ width: "100%", height: "100%" }} accessible={false} />
                ) : (
                  <Svg width="100%" height="100%" preserveAspectRatio="none">
                    <Defs>
                      <LinearGradient id={`thumb-${scene.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                        <Stop offset="0%" stopColor={scene.previewColors[0]} />
                        <Stop offset="100%" stopColor={scene.previewColors[1]} />
                      </LinearGradient>
                    </Defs>
                    <Rect width="100%" height="100%" fill={`url(#thumb-${scene.id})`} />
                  </Svg>
                )
              }
            />
            );
          })}

          {backdrop.source === "local" && backdrop.localUri ? (
            <SceneCard
              title={backdrop.localName ?? "Device image"}
              selected
              onPress={() => undefined}
              preview={<Image source={{ uri: backdrop.localUri }} contentFit="cover" style={{ width: "100%", height: "100%" }} accessible={false} />}
            />
          ) : null}

          {userLibrary?.backgrounds.map((bg) => (
            <SceneCard
              key={`custom-${bg.id}`}
              title={bg.name}
              selected={backdrop.source === "custom" && backdrop.id === bg.id}
              onPress={() => void selectCustom(bg)}
              onDelete={() => void deleteCustom(bg.id)}
              preview={<View style={{ flex: 1, backgroundColor: color.selected }} />}
            />
          ))}

          {flatOfficial.slice(0, 6).map((bg) => (
            <SceneCard
              key={`official-${bg.id}`}
              title={bg.name}
              selected={backdrop.source === "official" && backdrop.id === bg.id}
              onPress={() => void selectOfficial(bg.id)}
              preview={<View style={{ flex: 1, backgroundColor: color.selected }} />}
            />
          ))}
        </View>
      </Stack>

      <Button title="Upload an image" icon="image" variant="ghost" onPress={() => setUploadOpen(true)} />
      <Text variant="caption" tone="soft">
        Uploaded device images stay private on this device; account uploads sync safely via Sylf.
      </Text>

      <Divider />

      <Stack gap="sm">
        <Slider
          label="Scene dimming"
          min={0}
          max={0.75}
          step={0.05}
          value={backdrop.dimAmount}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(dimAmount) => focusPreferencesStore.setBackdrop({ dimAmount })}
        />
        <Slider
          label="Contrast scrim"
          min={0.05}
          max={0.85}
          step={0.05}
          value={backdrop.scrimOpacity}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(scrimOpacity) => focusPreferencesStore.setBackdrop({ scrimOpacity })}
        />
      </Stack>

      <CustomUploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} />
    </Stack>
  );
}
