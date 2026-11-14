// A checklist Sylvie wrote (`- [ ]`, `- [x]`). Ticking a box is the person's own note to self on this screen: it is not saved and changes nothing else.
import { useState } from "react";
import { View } from "react-native";
import { Icon, Press, useTheme } from "@sylf/design-system";
import type { Span } from "../parse";
import { plainText, Spans } from "../Spans";

export function Checklist({ items }: { items: { checked: boolean; spans: Span[] }[] }) {
  const { color, shape, space } = useTheme();
  const [ticks, setTicks] = useState<Record<number, boolean>>({});
  return (
    <View testID="sylvie-checklist" style={{ gap: space.xs }}>
      {items.map((item, index) => {
        const checked = ticks[index] ?? item.checked;
        return (
          <Press key={index} role="checkbox" checked={checked} label={plainText(item.spans) || "Item"} feedback="none" minHit={32} testID={`sylvie-check-${index}`}
            onPress={() => setTicks((old) => ({ ...old, [index]: !checked }))} bodyStyle={{ flexDirection: "row", alignItems: "flex-start", gap: space.sm }}>
            <View style={{ width: 18, height: 18, marginTop: 1, borderRadius: Math.min(4, shape.radius.xs + 1), borderWidth: 1.5, borderColor: checked ? color.accent.fill : color.lineStrong, backgroundColor: checked ? color.accent.fill : "transparent", alignItems: "center", justifyContent: "center" }}>
              {checked ? <Icon name="check" size={13} color={color.accent.on} /> : null}
            </View>
            <View style={{ flex: 1, opacity: checked ? 0.62 : 1 }}><Spans spans={item.spans} tone={checked ? "soft" : undefined} /></View>
          </Press>
        );
      })}
    </View>
  );
}
