import { useState } from "react";
import { View } from "react-native";
import { Button, Chip, Dialog, Press, Row, Stack, Text, TextField, useNotice, useTheme } from "@sylf/design-system";
import { useLiveBackend } from "../../backend";
import { pickLocalBackdropFile } from "../background-file";
import { focusPreferencesStore } from "../preferences";
import { useFocusBackground } from "../useFocusBackground";

const POSITIONS = [
  { value: "center", label: "Center" },
  { value: "upper", label: "Upper" },
  { value: "lower", label: "Lower" },
];

export function CustomUploadDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { color, shape, space, surface } = useTheme();
  const backend = useLiveBackend();
  const notice = useNotice();
  const { uploadCustom, userLibrary } = useFocusBackground();
  const [name, setName] = useState("");
  const [focalX, setFocalX] = useState(50);
  const [focalY, setFocalY] = useState(50);
  const [timerPosition, setTimerPosition] = useState("center");
  const [busy, setBusy] = useState(false);

  const count = userLibrary?.backgrounds.length ?? 0;
  const max = userLibrary?.quota?.max ?? 10;

  const submitServerUpload = async () => {
    setBusy(true);
    try {
      const result = await uploadCustom({
        name: name.trim() || "Custom scene",
        focalX,
        focalY,
        timerPosition,
      });
      if (result.ok) {
        notice(`Uploaded "${result.background.name}".`);
        setName("");
        onClose();
      } else if (!("cancelled" in result && result.cancelled)) {
        notice(result.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const submitLocalUpload = async () => {
    setBusy(true);
    try {
      const picked = await pickLocalBackdropFile();
      if (!picked) return;
      focusPreferencesStore.setBackdrop({
        source: "local",
        id: null,
        localUri: picked.uri,
        localName: name.trim() || picked.name,
        focalX,
        focalY,
      });
      notice("Image loaded on this device.");
      setName("");
      onClose();
    } catch {
      notice("That image could not be read.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Upload backdrop image"
      message="Choose the image focal point and where your timer sits. Uploaded account scenes sync safely; local files stay privately on this device."
      actions={[{ label: "Cancel", onPress: onClose }]}
    >
      <Stack gap="md" style={{ marginTop: space.sm }}>
        <TextField
          label="Backdrop name"
          placeholder="e.g. Rainy desk window"
          value={name}
          onChangeText={setName}
        />

        <Stack gap="xs">
          <Text variant="caption" tone="soft">Focal point (X {focalX}%, Y {focalY}%)</Text>
          <View
            style={{
              height: 100,
              borderRadius: shape.radius.md,
              backgroundColor: color.sunken,
              borderWidth: 1,
              borderColor: color.line,
              justifyContent: "space-between",
              padding: space.xs,
            }}
          >
            {[25, 50, 75].map((y) => (
              <Row key={y} justify="space-between" style={{ flex: 1 }}>
                {[25, 50, 75].map((x) => {
                  const selected = focalX === x && focalY === y;
                  return (
                    <Press
                      key={`${x}-${y}`}
                      label={`Focal ${x}% horizontal, ${y}% vertical`}
                      radius={shape.radius.sm}
                      onPress={() => { setFocalX(x); setFocalY(y); }}
                      style={{ flex: 1, margin: 2 }}
                      bodyStyle={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: selected ? color.accent.fill : surface("raised").backgroundColor,
                        borderRadius: shape.radius.sm,
                      }}
                    >
                      <Text variant="micro" tone={selected ? "onFill" : "soft"}>
                        {x === 50 && y === 50 ? "Center" : "•"}
                      </Text>
                    </Press>
                  );
                })}
              </Row>
            ))}
          </View>
        </Stack>

        <Stack gap="xs">
          <Text variant="caption" tone="soft">Recommended timer placement</Text>
          <Row gap="xs" wrap>
            {POSITIONS.map((opt) => (
              <Chip
                key={opt.value}
                radio
                label={opt.label}
                selected={timerPosition === opt.value}
                onPress={() => setTimerPosition(opt.value)}
              />
            ))}
          </Row>
        </Stack>

        <Stack gap="xs">
          {backend ? (
            <Button
              title={busy ? "Uploading…" : `Upload to Sylf library (${count}/${max})`}
              variant="emphasis"
              icon="image"
              disabled={busy || count >= max}
              onPress={() => void submitServerUpload()}
            />
          ) : null}
          <Button
            title="Use an image stored only on this device"
            variant={backend ? "ghost" : "emphasis"}
            icon="fileImport"
            disabled={busy}
            onPress={() => void submitLocalUpload()}
          />
        </Stack>
      </Stack>
    </Dialog>
  );
}
