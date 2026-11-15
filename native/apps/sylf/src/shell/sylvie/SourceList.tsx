// The pages Sylvie found and read on the web for one of her steps (Stage 5), as her canvas source cards and her window both show them.
// Nothing is fetched on the device: no favicon, no preview image (privacy and tracking), so each page is shown by its site's initial. Its
// title is a link that opens in the browser only when the student presses it, and only an http(s) link (`safeHref`), the way links in her
// words open. The pages she read come first; the rest are one press away.
import { useState } from "react";
import { Linking, View } from "react-native";
import { Button, Text, useTheme } from "@sylf/design-system";
import type { SylvieSource } from "@sylf/backend";
import { safeHref } from "../rich-text/parse";

/** "8 found · 2 read", for a step's chip. */
export function sourceCount(sources: readonly SylvieSource[]): string {
  const read = sources.filter((source) => source.read).length;
  return `${sources.length} found${read ? ` · ${read} read` : ""}`;
}

function SourceRow({ source, testID }: { source: SylvieSource; testID?: string }) {
  const { color, space } = useTheme();
  const href = safeHref(source.url);
  const initial = (source.site.replace(/^www\./, "").match(/[a-z0-9]/i)?.[0] ?? "·").toUpperCase();
  return (
    <View role="listitem" testID={testID} style={{ flexDirection: "row", alignItems: "flex-start", gap: space.sm }}>
      <View aria-hidden style={{ width: 20, height: 20, marginTop: 1, borderRadius: 10, borderWidth: 1, borderColor: color.line, backgroundColor: color.plane, alignItems: "center", justifyContent: "center" }}>
        <Text variant="caption" tone="soft" style={{ fontSize: 11, lineHeight: 14 }}>{initial}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        {href ? (
          <Text variant="small" numberOfLines={2} accessibilityRole="link" accessibilityHint={`Opens ${source.site} in your browser`}
            style={{ color: color.accent.ink, textDecorationLine: "underline" }} onPress={() => void Linking.openURL(href)}>{source.title}</Text>
        ) : <Text variant="small" numberOfLines={2}>{source.title}</Text>}
        <Text variant="caption" tone="soft" numberOfLines={1}>{source.read ? `${source.site} · Read` : source.site}</Text>
      </View>
    </View>
  );
}

/** Pages she found, read ones first, `first` of them shown until the student asks for the rest. */
export function SourceList({ sources, first = 1, testID }: { sources: readonly SylvieSource[]; first?: number; testID?: string }) {
  const { space } = useTheme();
  const [all, setAll] = useState(false);
  const ordered = [...sources.filter((source) => source.read), ...sources.filter((source) => !source.read)];
  const shown = all ? ordered : ordered.slice(0, first);
  if (!ordered.length) return null;
  return (
    <View role="list" aria-label="Pages Sylvie found" testID={testID} style={{ gap: space.xs }}>
      {shown.map((source, index) => <SourceRow key={source.url} source={source} testID={testID ? `${testID}-${index}` : undefined} />)}
      {ordered.length > first ? (
        <View style={{ flexDirection: "row" }}>
          <Button title={all ? "Show fewer" : `Show all ${ordered.length}`} size="small" variant="ghost" testID={testID ? `${testID}-more` : undefined} onPress={() => setAll((open) => !open)} />
        </View>
      ) : null}
    </View>
  );
}
