import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { Activity, Button, Chip, IconButton, ListRow, Row, Slider, Stack, Text, useNotice, useTheme } from "@sylf/design-system";
import { currentBackend, useAuth, useLiveBackend } from "../../backend";
import { useSoundCatalog } from "../../audio/catalog";
import { audioEngine, setAudioAssetResolver, useAudio, type AudioState } from "../../audio/engine";
import { AMBIENT_CATALOG, AMBIENT_MIX_PRESETS, MAX_AMBIENT_LAYERS } from "../../audio/mixer";
import { pickAudioFile } from "../../files/pick";

function statusText(status: AudioState["status"]) {
  if (status === "loading") return "Loading audio…";
  if (status === "failed") return "Couldn’t play this audio";
  if (status === "playing") return "Playing";
  if (status === "paused") return "Paused";
  return "Catalog or local file";
}

function transportIcon(status: AudioState["status"]) {
  if (status === "loading") return { icon: "close", label: "Cancel loading" } as const;
  if (status === "playing") return { icon: "pause", label: "Pause track" } as const;
  if (status === "failed") return { icon: "reset", label: "Retry track" } as const;
  return { icon: "play", label: "Play track" } as const;
}

export function FocusAudioMixerTool() {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const { userId } = useAuth();
  const notice = useNotice();
  const { track, status, volume, layers, masterVolume, muted, activePresetId } = useAudio();
  const catalogResult = useSoundCatalog();
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (backend) setAudioAssetResolver((path) => backend.client.assetUrl(path));
  }, [backend]);

  const pickLocalFile = async () => {
    setPicking(true);
    try {
      const file = await pickAudioFile();
      if (!file) return;
      const release = file.uri.startsWith("blob:") ? () => URL.revokeObjectURL(file.uri) : undefined;
      if (currentBackend()?.auth.getSnapshot().userId !== userId) {
        release?.();
        return;
      }
      audioEngine.play({ id: `file:${file.uri}`, title: file.name, url: file.uri, release });
    } catch {
      notice("That audio file could not be opened.");
    } finally {
      setPicking(false);
    }
  };

  return (
    <ScrollView
      testID="focus-audio-mixer"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.md }}
    >
      <Row justify="space-between" align="center">
        <Stack gap="hair">
          <Text variant="label">Master & layers ({layers.length}/{MAX_AMBIENT_LAYERS})</Text>
          <Text variant="caption" tone="soft">
            Blend up to {MAX_AMBIENT_LAYERS} ambient sounds or play a local file
          </Text>
        </Stack>
        <IconButton
          icon="audio"
          size="small"
          active={muted}
          label={muted ? "Unmute soundscape" : "Mute soundscape"}
          onPress={() => audioEngine.setMuted(!muted)}
        />
      </Row>

      <Slider
        label="Master volume"
        value={masterVolume}
        format={(v) => (muted ? "Muted" : `${Math.round(v * 100)}%`)}
        onChange={audioEngine.setMasterVolume}
      />

      {track ? (
        <Stack gap="xs" style={{ paddingVertical: space.xs }}>
          <Row gap="sm" align="center">
            <IconButton
              {...transportIcon(status)}
              size="small"
              active={status === "playing"}
              onPress={audioEngine.toggle}
            />
            <Stack flex={1} gap="hair">
              <Text variant="label" numberOfLines={1} testID="audio-track-title">
                {track.title}
              </Text>
              <Text variant="caption" tone={status === "failed" ? "critical" : "soft"} testID="audio-status">
                {statusText(status)}
              </Text>
            </Stack>
            <IconButton icon="close" size="small" bare label="Stop primary track" onPress={audioEngine.stop} />
          </Row>
          <Slider
            label="Track level"
            value={volume}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={audioEngine.setVolume}
          />
        </Stack>
      ) : null}

      <Button
        title={picking ? "Opening file…" : "Open audio file"}
        icon="fileImport"
        variant="ghost"
        disabled={picking}
        testID="audio-open-file"
        onPress={() => void pickLocalFile()}
      />

      <Stack gap="xs">
        <Text variant="label">Mix presets</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {AMBIENT_MIX_PRESETS.map((preset) => (
            <Chip
              key={preset.id}
              label={preset.title}
              selected={activePresetId === preset.id || (preset.id === "silent" && layers.length === 0)}
              onPress={() => audioEngine.applyPreset(preset.id)}
            />
          ))}
        </View>
      </Stack>

      {layers.length > 0 ? (
        <Stack gap="xs">
          <Row justify="space-between" align="center">
            <Text variant="label">Active channels</Text>
            <Button title="Clear all" size="small" variant="ghost" onPress={audioEngine.stopLayers} />
          </Row>
          {layers.map((layer) => (
            <Stack key={layer.id} gap="hair">
              <Row justify="space-between" align="center">
                <Text variant="small" tone={layer.status === "failed" ? "critical" : "ink"}>
                  {layer.title}
                </Text>
                <IconButton icon="close" size="small" bare label={`Remove ${layer.title}`} onPress={() => audioEngine.removeLayer(layer.id)} />
              </Row>
              <Slider
                label={layer.title}
                value={layer.volume}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => audioEngine.setLayerVolume(layer.id, v)}
              />
            </Stack>
          ))}
        </Stack>
      ) : null}

      <Stack gap="xs">
        <Text variant="label">Ambient library</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {AMBIENT_CATALOG.map((entry) => {
            const active = layers.some((l) => l.id === entry.id);
            const disabled = !active && layers.length >= MAX_AMBIENT_LAYERS;
            return (
              <Chip
                key={entry.id}
                label={entry.title}
                selected={active}
                disabled={disabled}
                onPress={() => audioEngine.toggleLayer(entry.id)}
              />
            );
          })}
        </View>
      </Stack>

      {catalogResult?.data?.length ? (
        <Stack gap="xs">
          <Text variant="label">Account soundscapes</Text>
          {catalogResult.data.map((sound) => {
            const selected = sound.id === track?.id;
            return (
              <ListRow
                key={sound.id}
                title={sound.title}
                detail={selected ? statusText(status) : sound.detail}
                icon={selected && status === "playing" ? "pause" : "play"}
                selected={selected}
                onPress={() => {
                  if (selected) audioEngine.toggle();
                  else audioEngine.play(sound);
                }}
              />
            );
          })}
        </Stack>
      ) : catalogResult === null && backend ? (
        <Activity label="Loading soundscapes" />
      ) : null}
    </ScrollView>
  );
}
