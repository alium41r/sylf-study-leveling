// The Focus Space's sound window. A "now playing" card on top holds what is sounding and the one volume for all of it;
// below, Ambience builds a mix (a scene to start from, the layers in it with their levels, and the library of sounds by
// kind) and Music plays one track from the account's library or from a file on this device.
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import {
  Activity,
  Button,
  Icon,
  IconButton,
  Press,
  Row,
  Segmented,
  Slider,
  Stack,
  Text,
  fade,
  useNotice,
  useTheme,
  type IconName,
} from "@sylf/design-system";
import { currentBackend, useAuth, useLiveBackend } from "../../backend";
import { useSoundCatalog } from "../../audio/catalog";
import { audioEngine, setAudioAssetResolver, useAudio, type AmbientLayerState, type AudioState } from "../../audio/engine";
import { AMBIENT_CATALOG, AMBIENT_MIX_PRESETS, MAX_AMBIENT_LAYERS, type AmbientCatalogEntry } from "../../audio/mixer";
import { pickAudioFile } from "../../files/pick";
import { useFocusPreferences } from "../preferences";

const SOUND_ICONS: Record<string, IconName> = {
  rain: "rain",
  storm: "storm",
  wind: "wind",
  waves: "waves",
  stream: "drop",
  birds: "leaf",
  "summer-night": "moon",
  fireplace: "flame",
  cafe: "cup",
  train: "train",
  city: "city",
  keyboard: "keyboard",
  "brown-noise": "noise",
  "white-noise": "noise",
};

const SCENE_ICONS: Record<string, IconName> = {
  silent: "stop",
  "rainy-library": "rain",
  "forest-morning": "leaf",
  "stormy-cabin": "storm",
  "deep-focus-noise": "noise",
  "cafe-study": "cup",
};

const CATEGORY_ORDER: readonly AmbientCatalogEntry["category"][] = ["Nature", "Cozy", "Urban", "Noise"];

const soundIcon = (id: string): IconName => SOUND_ICONS[id] ?? "audio";
const percent = (v: number) => `${Math.round(v * 100)}%`;

function statusText(status: AudioState["status"]) {
  if (status === "loading") return "Loading audio…";
  if (status === "failed") return "Couldn’t play this audio";
  if (status === "playing") return "Playing";
  if (status === "paused") return "Paused";
  return "Ready";
}

function transportIcon(status: AudioState["status"]) {
  if (status === "loading") return { icon: "close", label: "Cancel loading" } as const;
  if (status === "playing") return { icon: "pause", label: "Pause track" } as const;
  if (status === "failed") return { icon: "reset", label: "Retry track" } as const;
  return { icon: "play", label: "Play track" } as const;
}

/** Five bars that move while anything plays, and rest low when nothing does. Still motion keeps them still. */
function LevelBars({ playing }: { playing: boolean }) {
  const { color, motion, shape } = useTheme();
  // In low power the meter holds its shape instead of dancing, so a playing mix costs no frames.
  const { comfort } = useFocusPreferences();
  return (
    <View
      aria-hidden
      style={{
        width: 48,
        height: 48,
        borderRadius: shape.radius.md,
        backgroundColor: playing ? color.accent.wash : color.sunken,
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "center",
        gap: 3,
        paddingBottom: 12,
      }}
    >
      {[0.55, 0.9, 0.7, 1, 0.6].map((peak, index) => (
        <Bar key={index} index={index} peak={peak} playing={playing && motion.amount > 0 && !comfort.lowPower} still={playing} color={playing ? color.accent.mote : color.inkFaint} radius={Math.min(2, shape.radius.xs)} />
      ))}
    </View>
  );
}

function Bar({ index, peak, playing, still, color, radius }: { index: number; peak: number; playing: boolean; still: boolean; color: string; radius: number }) {
  const { motion } = useTheme();
  const level = useSharedValue(0.25);
  useEffect(() => {
    cancelAnimation(level);
    if (!playing) {
      // At rest the bars keep their shape, lower, so the artwork still reads as a level meter.
      level.value = fade(peak * (still ? 0.7 : 0.4), motion, "base");
      return;
    }
    const up = 360 + index * 70;
    level.value = withDelay(
      index * 90,
      withRepeat(
        withSequence(
          withTiming(peak, { duration: up, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.3 + (index % 2) * 0.15, { duration: up + 120, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        true
      )
    );
    return () => cancelAnimation(level);
  }, [playing, still, peak, index, level, motion]);
  const style = useAnimatedStyle(() => ({ height: 4 + level.value * 20 }));
  return <Animated.View style={[{ width: 4, borderRadius: radius, backgroundColor: color }, style]} />;
}

function NowPlaying() {
  const { color, shape, space, surface } = useTheme();
  const { track, status, volume, layers, masterVolume, muted, activePresetId } = useAudio();
  const layerPlaying = layers.some((layer) => layer.status === "playing");
  const anything = status === "playing" || layerPlaying;
  const playing = anything && !muted;
  const preset = activePresetId ? AMBIENT_MIX_PRESETS.find((p) => p.id === activePresetId) : undefined;

  const heading = track && layers.length
    ? `${track.title} + ${layers.length === 1 ? layers[0]!.title : `${layers.length} sounds`}`
    : track
      ? track.title
      : preset && preset.id !== "silent"
        ? preset.title
        : layers.length === 1
          ? layers[0]!.title
          : layers.length
            ? "Your mix"
            : "Nothing playing";
  const detail = muted
    ? "Muted"
    : !track && !layers.length
      ? "Pick a scene or a sound below"
      : layers.length
        ? `${layers.length} of ${MAX_AMBIENT_LAYERS} layers${anything ? " · playing" : ""}`
        : statusText(status);

  return (
    <View
      testID="audio-now-playing"
      style={[
        surface("raised", "lg"),
        { borderRadius: shape.radius.lg, borderWidth: 1, borderColor: playing ? color.accent.line : color.line, padding: space.md, gap: space.sm },
      ]}
    >
      <Row gap="md" align="center">
        <LevelBars playing={playing} />
        <Stack flex={1} gap="hair" style={{ minWidth: 0 }} accessibilityLiveRegion="polite">
          <Text variant="micro" tone={playing ? "accent" : "faint"}>{playing ? "Now playing" : muted && anything ? "Muted" : track || layers.length ? "Not playing" : "Quiet"}</Text>
          <Text variant="subheading" numberOfLines={1}>{heading}</Text>
          <Text variant="caption" tone="soft" numberOfLines={1}>{detail}</Text>
        </Stack>
        <IconButton
          icon="audio"
          active={!muted && anything}
          size="small"
          label={muted ? "Unmute everything" : "Mute everything"}
          testID="audio-mute"
          onPress={() => audioEngine.setMuted(!muted)}
        />
      </Row>
      <Row gap="sm" align="center">
        <Icon name="minus" size={14} color={color.inkFaint} />
        <View style={{ flex: 1 }}>
          <Slider label="Volume for everything" hideValue value={masterVolume} disabled={muted} onChange={audioEngine.setMasterVolume} />
        </View>
        <Text variant="value" tone="soft" style={{ minWidth: 40, textAlign: "right" }}>{muted ? "Muted" : percent(masterVolume)}</Text>
      </Row>

      {track ? (
        <View style={{ borderTopWidth: 1, borderTopColor: color.line, paddingTop: space.sm, gap: space.xs }}>
          <Row gap="sm" align="center">
            <IconButton {...transportIcon(status)} size="small" active={status === "playing"} testID="audio-transport" onPress={audioEngine.toggle} />
            <Stack flex={1} gap="hair" style={{ minWidth: 0 }}>
              <Text variant="label" numberOfLines={1} testID="audio-track-title">{track.title}</Text>
              <Text variant="caption" tone={status === "failed" ? "critical" : "soft"} testID="audio-status">{statusText(status)}</Text>
            </Stack>
            <IconButton icon="close" size="small" bare label="Stop the track" onPress={audioEngine.stop} />
          </Row>
          <Slider label="Track level" value={volume} format={percent} onChange={audioEngine.setVolume} />
        </View>
      ) : null}
    </View>
  );
}

function SceneCard({ id, title, description, selected, onPress }: { id: string; title: string; description: string; selected: boolean; onPress: () => void }) {
  const { color, shape, space } = useTheme();
  return (
    <Press
      label={`${title}. ${description}`}
      selected={selected}
      radius={shape.radius.md}
      testID={`audio-scene-${id}`}
      onPress={onPress}
      bodyStyle={{
        width: 128,
        minHeight: 112,
        padding: space.sm + 2,
        gap: space.xs,
        borderRadius: shape.radius.md,
        borderWidth: 1,
        borderColor: selected ? color.accent.line : color.line,
        backgroundColor: selected ? color.selected : color.raised,
      }}
    >
      <Icon name={SCENE_ICONS[id] ?? "audio"} size={20} color={selected ? color.ink : color.inkSoft} active={selected} />
      <Text variant="small" numberOfLines={1}>{title}</Text>
      <Text variant="caption" tone="soft" numberOfLines={2}>{description}</Text>
    </Press>
  );
}

function MixLayer({ layer }: { layer: AmbientLayerState }) {
  const { color, shape, space } = useTheme();
  const failed = layer.status === "failed";
  return (
    <View testID={`audio-layer-${layer.id}`} style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
      <View style={{ width: 32, height: 32, borderRadius: shape.radius.sm, alignItems: "center", justifyContent: "center", backgroundColor: color.accent.wash }}>
        <Icon name={soundIcon(layer.id)} size={16} color={color.ink} active={layer.status === "playing"} />
      </View>
      <Stack flex={1} gap="hair" style={{ minWidth: 0 }}>
        <Row justify="space-between" align="center">
          <Text variant="small" numberOfLines={1} tone={failed ? "critical" : "ink"} style={{ flexShrink: 1 }}>
            {layer.title}
          </Text>
          <Text variant="caption" tone="soft">{failed ? "Failed" : layer.status === "loading" ? "Loading…" : percent(layer.volume)}</Text>
        </Row>
        <Slider label={`${layer.title} level`} hideValue value={layer.volume} onChange={(v) => audioEngine.setLayerVolume(layer.id, v)} />
      </Stack>
      <IconButton icon="close" size="small" bare label={`Remove ${layer.title}`} onPress={() => audioEngine.removeLayer(layer.id)} />
    </View>
  );
}

function SoundTile({ entry, active, disabled }: { entry: AmbientCatalogEntry; active: boolean; disabled: boolean }) {
  const { color, shape, space } = useTheme();
  return (
    <Press
      label={active ? `Remove ${entry.title} from the mix` : disabled ? `${entry.title}. The mix is full` : `Add ${entry.title}`}
      selected={active}
      disabled={disabled}
      radius={shape.radius.md}
      testID={`audio-sound-${entry.id}`}
      style={{ width: "48%", flexGrow: 1 }}
      onPress={() => audioEngine.toggleLayer(entry.id)}
      bodyStyle={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.sm,
        paddingHorizontal: space.sm,
        borderRadius: shape.radius.md,
        borderWidth: 1,
        borderColor: active ? color.accent.line : color.line,
        backgroundColor: active ? color.selected : color.raised,
      }}
    >
      <Icon name={soundIcon(entry.id)} size={18} color={active ? color.ink : color.inkSoft} active={active} />
      <Text variant="small" numberOfLines={1} style={{ flex: 1 }}>
        {entry.title}
      </Text>
      <Icon name={active ? "check" : "plus"} size={14} color={active ? color.accent.ink : color.inkFaint} />
    </Press>
  );
}

function AmbiencePane() {
  const { space } = useTheme();
  const { layers, activePresetId } = useAudio();
  const full = layers.length >= MAX_AMBIENT_LAYERS;
  const groups = useMemo(
    () => CATEGORY_ORDER.map((category) => ({ category, entries: AMBIENT_CATALOG.filter((entry) => entry.category === category) })),
    []
  );

  return (
    <Stack gap="lg">
      <Stack gap="sm">
        <Text variant="label" tone="soft" role="heading" aria-level={3}>Scenes</Text>
        <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }} style={{ flexGrow: 0 }}>
          {AMBIENT_MIX_PRESETS.map((preset) => (
            <SceneCard
              key={preset.id}
              id={preset.id}
              title={preset.title}
              description={preset.description}
              selected={activePresetId === preset.id || (preset.id === "silent" && layers.length === 0)}
              onPress={() => audioEngine.applyPreset(preset.id)}
            />
          ))}
        </ScrollView>
      </Stack>

      {layers.length ? (
        <Stack gap="sm" testID="audio-mix">
          <Row justify="space-between" align="center">
            <Text variant="label" tone="soft" role="heading" aria-level={3}>
              {`Your mix · ${layers.length} of ${MAX_AMBIENT_LAYERS}`}
            </Text>
            <Button title="Clear" size="small" variant="ghost" icon="close" onPress={audioEngine.stopLayers} />
          </Row>
          {layers.map((layer) => (
            <MixLayer key={layer.id} layer={layer} />
          ))}
        </Stack>
      ) : null}

      <Stack gap="md">
        <Row justify="space-between" align="center">
          <Text variant="label" tone="soft" role="heading" aria-level={3}>Sounds</Text>
          {full ? <Text variant="caption" tone="caution">The mix is full</Text> : null}
        </Row>
        {groups.map(({ category, entries }) => (
          <Stack key={category} gap="xs">
            <Text variant="micro" tone="faint">{category}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
              {entries.map((entry) => {
                const active = layers.some((layer) => layer.id === entry.id);
                return <SoundTile key={entry.id} entry={entry} active={active} disabled={!active && full} />;
              })}
            </View>
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
}

function MusicPane() {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const { userId } = useAuth();
  const notice = useNotice();
  const { track, status } = useAudio();
  const catalogResult = useSoundCatalog();
  const [picking, setPicking] = useState(false);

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

  const tracks = catalogResult?.data ?? [];
  return (
    <Stack gap="lg">
      <Button
        title={picking ? "Opening file…" : "Play a file from this device"}
        icon="fileImport"
        variant="ghost"
        fill
        disabled={picking}
        testID="audio-open-file"
        onPress={() => void pickLocalFile()}
      />
      <Stack gap="sm">
        <Text variant="label" tone="soft" role="heading" aria-level={3}>Library</Text>
        {tracks.length ? (
          <Stack gap="xs">
            {tracks.map((sound) => {
              const selected = sound.id === track?.id;
              const playing = selected && status === "playing";
              return (
                <TrackRow
                  key={sound.id}
                  title={sound.title}
                  detail={selected ? statusText(status) : sound.detail}
                  selected={selected}
                  playing={playing}
                  onPress={() => (selected ? audioEngine.toggle() : audioEngine.play(sound))}
                />
              );
            })}
          </Stack>
        ) : catalogResult === null && backend ? (
          <Activity label="Loading the library" />
        ) : (
          <Text variant="small" tone="soft" style={{ paddingVertical: space.sm }}>
            {backend ? "No tracks in your library yet." : "Sign in to play tracks from your library."}
          </Text>
        )}
      </Stack>
    </Stack>
  );
}

function TrackRow({ title, detail, selected, playing, onPress }: { title: string; detail: string; selected: boolean; playing: boolean; onPress: () => void }) {
  const { color, shape, space } = useTheme();
  return (
    <Press
      label={playing ? `Pause ${title}` : `Play ${title}`}
      selected={selected}
      radius={shape.radius.md}
      onPress={onPress}
      bodyStyle={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.sm,
        paddingHorizontal: space.sm,
        borderRadius: shape.radius.md,
        borderWidth: 1,
        borderColor: selected ? color.accent.line : color.line,
        backgroundColor: selected ? color.selected : color.raised,
      }}
    >
      <View style={{ width: 30, height: 30, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: selected ? color.accent.fill : color.sunken }}>
        <Icon name={playing ? "pause" : "play"} size={12} color={selected ? color.accent.on : color.inkSoft} />
      </View>
      <Stack flex={1} gap="hair" style={{ minWidth: 0 }}>
        <Text variant="small" numberOfLines={1}>{title}</Text>
        <Text variant="caption" tone="soft" numberOfLines={1}>{detail}</Text>
      </Stack>
    </Press>
  );
}

type Pane = "ambience" | "music";

export function FocusAudioMixerTool() {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const { track, layers } = useAudio();
  // Opens where the sound already is: Music for a track alone, Ambience otherwise.
  const [pane, setPane] = useState<Pane>(() => (track && !layers.length ? "music" : "ambience"));

  useEffect(() => {
    if (backend) setAudioAssetResolver((path) => backend.client.assetUrl(path));
  }, [backend]);

  return (
    <ScrollView
      testID="focus-audio-mixer"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.lg, paddingBottom: space.md }}
    >
      <NowPlaying />
      <Segmented<Pane>
        label="Sound source"
        value={pane}
        fit
        options={[
          { value: "ambience", label: "Ambience", icon: "waves" },
          { value: "music", label: "Music", icon: "audio" },
        ]}
        onChange={setPane}
      />
      {pane === "ambience" ? <AmbiencePane /> : <MusicPane />}
    </ScrollView>
  );
}

