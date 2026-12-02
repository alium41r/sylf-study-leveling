// Sylvie's note for the day, when she wrote one. One line and a way to read the rest. It is never forced: nothing here blocks Today, it loads after it,
// and without a briefing (the server's morning job may not have run) it renders nothing. Model text is drawn through RichText, never run.
import { Suspense, lazy, useMemo, useState } from "react";
import { View } from "react-native";
import { Button, Divider, Text, useTheme } from "@sylf/design-system";
import { useLiveBackend, useOptionalResource, RESOURCE_KEYS, joinInFlightHomeBootstrap } from "../../todayShell";

const LazyRichText = lazy(() =>
  import("../../../../shell/rich-text/RichText").then((m) => ({ default: m.RichText })),
);

const firstLine = (text: string) => text.replace(/[#*_`>]/g, "").split("\n").map((line) => line.trim()).find(Boolean) ?? "";

export function TodayBriefing() {
  const { space } = useTheme();
  const backend = useLiveBackend();
  const [open, setOpen] = useState(false);
  const resource = useMemo(
    () =>
      backend
        ? backend.resources.resource({
            key: RESOURCE_KEYS.todayBriefing,
            tags: ["sylvie"],
            ttlMs: 10 * 60_000,
            async load(signal) {
              const boot = await joinInFlightHomeBootstrap(backend, signal);
              if (boot) return boot.briefing.messages[0] ?? null;
              return (await backend.reads.briefing(signal)).messages[0] ?? null;
            },
          })
        : null,
    [backend],
  );
  const briefing = useOptionalResource(resource)?.data ?? null;
  const insightsResource = useMemo(
    () =>
      backend
        ? backend.resources.resource({
            key: RESOURCE_KEYS.todayInsights,
            tags: ["sylvie"],
            ttlMs: 30 * 60_000,
            async load(signal) {
              const boot = await joinInFlightHomeBootstrap(backend, signal);
              if (boot) return boot.insights;
              return backend.reads.insights(signal);
            },
          })
        : null,
    [backend],
  );
  const insights = (useOptionalResource(insightsResource)?.data ?? []).filter((item) => item.category !== "warning").slice(0, 3);
  if (!briefing && !insights.length) return null;
  return (
    <View testID="today-briefing" style={{ gap: space.sm }}>
      <Divider />
      {briefing ? (
        <>
          <Text variant="label" tone="soft">Sylvie's note for today</Text>
          {open ? (
            <Suspense fallback={<Text variant="small" numberOfLines={2}>{firstLine(briefing.content)}</Text>}>
              <LazyRichText text={briefing.content} />
            </Suspense>
          ) : (
            <Text variant="small" numberOfLines={2}>{firstLine(briefing.content)}</Text>
          )}
          <View style={{ flexDirection: "row" }}><Button title={open ? "Show less" : "Read more"} size="small" variant="ghost" testID="today-briefing-toggle" onPress={() => setOpen(!open)} /></View>
        </>
      ) : null}
      {insights.length ? (
        <View style={{ gap: space.xs }} testID="today-insights">
          <Text variant="label" tone="soft">Sylvie noticed</Text>
          {insights.map((item) => (
            <Suspense key={item.id} fallback={<Text variant="small" numberOfLines={2}>{firstLine(item.content)}</Text>}>
              <LazyRichText text={item.content} />
            </Suspense>
          ))}
        </View>
      ) : null}
    </View>
  );
}
