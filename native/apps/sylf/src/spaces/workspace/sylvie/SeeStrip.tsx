// "Sylvie can see": one quiet line above the ask bar while she is on the canvas (Stage 4). The first time there are windows she could see,
// it asks once, "Let Sylvie see your open windows?" (Yes / No / Choose), and the answer is kept on this device (owner, Q2). Then it lists
// what she is shown right now; a tap on a window offers "Show Sylvie this page" (a picture, sent with the next message) and "Hide from
// Sylvie", and Change lists every open window to choose from, or stops sharing. Pictures waiting to go with the next message show here too.
// Nothing is sent from here: what it lists is read only when a message is sent.
import { useRef, useState } from "react";
import { View } from "react-native";
import { Button, Icon, IconButton, Menu, Press, Text, useTheme, type IconName, type MenuItem, type ViewHandle } from "@sylf/design-system";
import { useSylvieCanvas } from "./SylvieCanvasContext";

export const STRIP_HEIGHT = 32;
/** Chips shown on the line before the rest are counted. */
const SHOWN = 3;

function Chip({ label, onPress, testID, icon, hint }: { label: string; onPress: () => void; testID: string; icon: IconName; hint: string }) {
  const { color, shape, space } = useTheme();
  return (
    // A long name gives way before a short one: with three windows shared, "Calculator" was cut to "C…" beside two long titles (Stage 6).
    <Press testID={testID} label={hint} role="button" onPress={onPress} minHit={32} radius={shape.radius.full} style={{ flexShrink: Math.max(1, label.length), minWidth: 64 }}
      bodyStyle={{ height: 24, maxWidth: 200, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: space.sm, backgroundColor: color.selected }}>
      <Icon name={icon} size={12} color={color.inkFaint} />
      <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>{label}</Text>
    </Press>
  );
}

export function SeeStrip() {
  const { shape, space, surface } = useTheme();
  const session = useSylvieCanvas();
  const anchor = useRef<ViewHandle>(null);
  const [menu, setMenu] = useState<string | null>(null);
  if (!session) return null;
  const { share, attachments } = session;
  const shown = share.items.filter((item) => item.shared);
  const target = menu && menu !== "change" ? share.items.find((item) => item.window.id === menu) : null;

  let items: MenuItem[] = [];
  if (menu === "change") {
    items = share.consent === "yes"
      ? [
        ...share.items.map((item) => ({ key: item.window.id, label: item.label, selected: item.shared, detail: item.shared ? "Sylvie can see this" : "Hidden from Sylvie", onSelect: () => share.setShared(item.window.id, !item.shared) })),
        // Every page that can be shown as a picture is offered here too: a window past the first few chips has no chip of its own to
        // press, so before Stage 6 its page could not be shown to her at all.
        ...shown.filter((item) => item.picture).map((item) => ({ key: `show-${item.window.id}`, label: `Show Sylvie: ${item.label}`, detail: "A picture, sent with your next message", icon: "image" as IconName, onSelect: () => void session.show(item.window) })),
        { key: "stop", label: "Stop letting Sylvie see windows", icon: "close" as IconName, destructive: true, onSelect: () => share.answer("no") },
      ]
      : [{ key: "allow", label: "Let Sylvie see your open windows", icon: "check" as IconName, onSelect: () => share.answer("yes") }];
  } else if (target) {
    items = [
      ...(target.picture ? [{ key: "show", label: "Show Sylvie this page", detail: "A picture, sent with your next message", icon: "image" as IconName, onSelect: () => void session.show(target.window) }] : []),
      { key: "hide", label: "Hide from Sylvie", icon: "close" as IconName, onSelect: () => share.setShared(target.window.id, false) },
    ];
  }

  const pictures = attachments.length ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs, flexShrink: 1, minWidth: 0 }} testID="sylvie-attachments">
      {attachments.map((item) => (
        <View key={item.key} style={{ flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0 }}>
          <Icon name="image" size={12} />
          <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1, marginLeft: 4 }} testID="sylvie-attachment">{item.label}</Text>
          <IconButton icon="close" size="small" bare label={`Don't send ${item.label}`} onPress={() => session.unattach(item.key)} />
        </View>
      ))}
    </View>
  ) : null;

  let line: React.ReactNode = null;
  if (share.consent === null) {
    // Asked once, the first time there is something she could see.
    line = share.items.length ? (
      <View testID="sylvie-consent" role="group" aria-label="Let Sylvie see your open windows?" style={{ flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 1, minWidth: 0 }}>
        <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1, marginRight: space.xs }}>Let Sylvie see your open windows?</Text>
        <Button title="Yes" size="small" variant="quiet" testID="sylvie-consent-yes" onPress={() => share.answer("yes")} />
        <Button title="No" size="small" variant="ghost" testID="sylvie-consent-no" onPress={() => share.answer("no")} />
        <Button title="Choose" size="small" variant="ghost" testID="sylvie-consent-choose" onPress={() => { share.answer("yes"); setMenu("change"); }} />
      </View>
    ) : null;
  } else if (share.consent === "no") {
    line = <Text variant="caption" tone="soft" numberOfLines={1} testID="sylvie-sees-none" style={{ flexShrink: 1 }}>Sylvie can't see your windows</Text>;
  } else if (share.items.length) {
    line = (
      <View testID="sylvie-sees" style={{ flexDirection: "row", alignItems: "center", gap: space.xs, flexShrink: 1, minWidth: 0 }}>
        <Text variant="caption" tone="soft" numberOfLines={1} style={{ flexShrink: 0 }}>Sylvie can see:</Text>
        {shown.length ? shown.slice(0, SHOWN).map((item) => <Chip key={item.window.id} label={item.label} icon="eye" hint={`${item.label}. Sylvie can see this window.`} testID={`sylvie-sees-${item.window.id}`} onPress={() => setMenu(item.window.id)} />)
          : <Text variant="caption" numberOfLines={1} testID="sylvie-sees-nothing">nothing</Text>}
        {shown.length > SHOWN ? <Press testID="sylvie-sees-more" label={`${shown.length - SHOWN} more windows Sylvie can see`} role="button" onPress={() => setMenu("change")} minHit={32} radius={shape.radius.full} bodyStyle={{ height: 24, paddingHorizontal: space.xs, justifyContent: "center" }}><Text variant="caption" tone="soft">+{shown.length - SHOWN}</Text></Press> : null}
      </View>
    );
  }
  if (!line && !pictures) return null;
  return (
    // Its own quiet surface, so it reads over a white page or a busy canvas alike.
    <View ref={anchor} collapsable={false} testID="sylvie-see-strip" style={[surface("float", "full"), { minHeight: STRIP_HEIGHT - 4, flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.md, paddingRight: space.xs, alignSelf: "flex-start", maxWidth: "100%" }]}>
      {line}
      {pictures}
      {share.consent !== null && share.items.length ? <View style={{ marginLeft: "auto" }}><Button title="Change" size="small" variant="ghost" testID="sylvie-sees-change" onPress={() => setMenu("change")} /></View> : null}
      <Menu open={!!menu && items.length > 0} anchor={anchor} onClose={() => setMenu(null)} items={items} label={target ? target.label : "What Sylvie can see"} side="top" />
    </View>
  );
}
