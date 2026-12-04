// Liquid Glass, for review: floating glass over vivid content, the controls and icons drawn for it, and its motion.
// Review tooling only. The vivid backdrop is painted from the theme's own accent and tone colors, so custom colors show.
import { useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { Button, Checkbox, Chip, Icon, IconButton, Marker, Menu, Plane, Readout, Row, Segmented, Slider, Stack, Text, Toggle, useAppearanceStore, useGlassLens, useNotice, useTheme, withAlpha, type IconName, type ViewHandle } from "@sylf/design-system";
import { Chapter, Specimen } from "./chrome";

const ICONS: IconName[] = ["home", "workspace", "world", "spaces", "today", "focus", "timer", "notes", "pdf", "whiteboard", "planner", "calendar", "sylvie", "resources", "settings", "search", "user", "bell", "palette", "folder", "play", "pause", "lock", "shield", "info", "warning", "eye", "trash", "bookmark", "mail", "globe", "image"];

/** Colorful, high-contrast content to look through: blobs of the theme's accent and tones, and a line of heavy type. */
function Backdrop({ height, children }: { height: number; children: ReactNode }) {
  const { color, shape, space } = useTheme();
  const blob = (fill: string, at: string, size: string) => `radial-gradient(${size} at ${at}, ${withAlpha(fill, 0.95)} 0%, ${withAlpha(fill, 0)} 70%)`;
  return (
    <View
      style={{
        height, borderRadius: shape.radius.xl, overflow: "hidden", backgroundColor: color.sunken,
        backgroundImage: [blob(color.accent.fill, "18% 30%", "38% 70%"), blob(color.critical.mark, "78% 22%", "34% 60%"), blob(color.positive.mark, "62% 88%", "40% 70%"), blob(color.caution.mark, "30% 92%", "30% 50%")].join(", "),
      }}
    >
      <View pointerEvents="none" style={{ position: "absolute", left: space.xl, right: space.xl, top: space.lg, gap: space.sm }}>
        <Text variant="hero" numberOfLines={1}>Look through it</Text>
        <Row gap="sm">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <View key={i} style={{ width: 14, height: 120, borderRadius: 7, backgroundColor: i % 2 ? color.ink : color.ground }} />)}</Row>
      </View>
      {children}
    </View>
  );
}

function LensPanel() {
  const { shape, space, color } = useTheme();
  const lens = useGlassLens(shape.radius.xl);
  return (
    <Plane level="float" radius="xl" onLayout={lens.onLayout} style={[lens.style, { position: "absolute", left: "8%", top: 70, width: 320, padding: space.lg, gap: space.xs }]}>
      <Text variant="heading">Floating glass</Text>
      <Text tone="soft">Secondary text keeps its contrast over anything.</Text>
      <Text variant="small" tone="faint">Tertiary, too.</Text>
      <Row gap="md" style={{ marginTop: space.xs }}>
        <Text variant="small" tone="accent">Accent</Text>
        <Text variant="small" style={{ color: color.positive.ink }}>Positive</Text>
        <Text variant="small" style={{ color: color.caution.ink }}>Caution</Text>
        <Text variant="small" style={{ color: color.critical.ink }}>Critical</Text>
      </Row>
    </Plane>
  );
}

function Pill() {
  const { shape, space } = useTheme();
  const lens = useGlassLens(shape.radius.full);
  const [on, setOn] = useState("timer");
  return (
    <Plane level="float" radius="full" onLayout={lens.onLayout} style={[lens.style, { position: "absolute", right: "6%", bottom: space.xl, flexDirection: "row", gap: 2, padding: space.xs }]}>
      {(["home", "timer", "notes", "calendar"] as IconName[]).map((icon) => <IconButton key={icon} icon={icon} label={icon} active={on === icon} onPress={() => setOn(icon)} />)}
    </Plane>
  );
}

export function GlassChapter() {
  const theme = useTheme();
  const { glass, space, color, motion } = theme;
  const store = useAppearanceStore();
  const notice = useNotice();
  const anchor = useRef<ViewHandle>(null);
  const [menu, setMenu] = useState(false);
  const [on, setOn] = useState(true);
  const [mode, setMode] = useState("focus");
  const [level, setLevel] = useState(0.4);
  const [tags, setTags] = useState<string[]>(["Reading"]);
  const [done, setDone] = useState(false);

  if (!glass) {
    return (
      <Chapter index="17" title="Liquid Glass" lede="Light, bent through water. Glass is a material: choose the Liquid Glass theme, or the Glass material in Theme Studio, to see it here.">
        <Button title="Use Liquid Glass" variant="emphasis" icon="palette" onPress={() => store.selectTheme("liquid")} />
      </Chapter>
    );
  }

  return (
    <Chapter index="17" title="Liquid Glass" lede="Content stays solid; what floats is glass. Light is painted once, so it costs nothing to keep, and every text role is solved to keep its contrast over the brightest and darkest thing behind it.">
      <Row gap="xl" wrap>
        <Readout value={glass.backdrop} label="Backdrop" />
        <Readout value={`${Math.round(glass.floatOpacity * 100)}%`} label="Tint" />
        <Readout value={glass.blur ? `${glass.blur} pt` : "None"} label="Blur" />
        <Readout value={`${glass.range[0].toFixed(2)}–${glass.range[1].toFixed(2)}`} label="Light range" />
        <Readout value={glass.lens ? "On" : "Off"} label="Lens" />
        <Readout value={motion.liquid ? "Liquid" : "Rigid"} label="Motion" />
      </Row>

      <Specimen label="Over vivid content" note={glass.backdrop === "live" ? "Blurred, intensified and compressed live, with the rim bending what is behind it." : glass.backdrop === "frosted" ? "Frosted: tablets cannot sample what is behind, so the glass leans on opacity." : "Solid: Reduce Transparency or More Contrast is on."}>
        <Backdrop height={360}>
          <LensPanel />
          <Pill />
        </Backdrop>
      </Specimen>

      <Specimen label="Controls" note="Press and hold the switch or the slider: the glass swells and clears into a lens. The tabs' lens flows between them.">
        <Stack gap="lg">
          <Row gap="lg" wrap>
            <Toggle label="Glass switch" value={on} onChange={setOn} />
            <Checkbox label="Checked" value={done} onChange={setDone} />
            <View style={{ width: 260 }}><Slider label="Level" value={level} onChange={setLevel} /></View>
          </Row>
          <Segmented label="Mode" value={mode} onChange={setMode} options={[{ value: "focus", label: "Focus", icon: "focus" }, { value: "break", label: "Break", icon: "timer" }, { value: "review", label: "Review", icon: "notes" }, { value: "rest", label: "Rest", icon: "today" }]} />
          <Row gap="sm" wrap>
            <Button title="Emphasis" variant="emphasis" icon="play" />
            <Button title="Solid" variant="solid" />
            <Button title="Quiet" variant="quiet" icon="calendar" />
            <Button title="Ghost" variant="ghost" />
            <IconButton icon="settings" label="Settings" />
          </Row>
          <Row gap="xs" wrap>{["Reading", "Practice", "Revision", "Notes"].map((tag) => <Chip key={tag} label={tag} selected={tags.includes(tag)} onPress={() => setTags((list) => (list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag]))} />)}</Row>
        </Stack>
      </Specimen>

      <Specimen label="Light physics" note="Touch any glass control: light blooms from the point of contact and drains when you let go. On desktop a soft highlight follows the pointer.">
        <Row gap="md" wrap>
          <View ref={anchor} collapsable={false}><Button title="Open a menu" variant="quiet" icon="chevronDown" onPress={() => setMenu(true)} /></View>
          <Button title="Send a notice" variant="quiet" icon="bell" onPress={() => notice("Saved to your notes", { action: { label: "Open", onPress: () => undefined } })} />
          <Row gap="sm"><Marker /><Marker breathing /><Text variant="small" tone="soft">The droplet</Text></Row>
        </Row>
        <Menu
          open={menu}
          anchor={anchor}
          onClose={() => setMenu(false)}
          label="Glass menu"
          items={[
            { key: "rename", label: "Rename", icon: "notes", shortcut: "F2", onSelect: () => undefined },
            { key: "duplicate", label: "Duplicate", icon: "folder", onSelect: () => undefined },
            { key: "move", label: "Move to…", icon: "arrowRight", onSelect: () => undefined },
            { key: "delete", label: "Delete", icon: "trash", destructive: true, onSelect: () => undefined },
          ]}
        />
      </Specimen>

      <Specimen label="Liquid icons" note="Rounded volumes of glass behind the line. Active icons fill with the accent and their mark becomes a glossy droplet.">
        <Row gap="md" wrap>
          {ICONS.map((name, i) => (
            <View key={name} style={{ width: 56, alignItems: "center", gap: space.xs }}>
              <Icon name={name} size={28} active={i % 5 === 0} color={i % 5 === 0 ? color.ink : color.inkSoft} />
              <Text variant="micro" tone="faint" numberOfLines={1}>{name}</Text>
            </View>
          ))}
        </Row>
      </Specimen>
    </Chapter>
  );
}
