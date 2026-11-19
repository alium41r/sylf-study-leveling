import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import * as Y from "yjs";
import { Button, Row, Segmented, Stack, Text, TextField, useNotice, useTheme } from "@sylf/design-system";
import type { StudySessionStorage } from "@sylf/spaces";
import { useAuth } from "../../backend";
import { usePlatformAdapters, useSessionState, useSpacesStore } from "../../context";
import { useNotesLibrary } from "../../notes/library";
import { RichText } from "../../rich-text/RichText";

export function scratchpadStorageKey(
  userId: number | null,
  sessionKey: string | null,
  questId: number | null,
  subjectId: number | null
): string {
  const owner = userId && userId > 0 ? `u${userId}` : "local";
  const scope = questId ? `q${questId}` : subjectId ? `s${subjectId}` : sessionKey ? `k-${sessionKey}` : "free";
  return `sylf.native.focus-scratchpad.v1.${owner}.${scope}`;
}

export function getCurrentScratchpadExcerpt(storage: StudySessionStorage | undefined, key: string): string {
  try {
    return storage?.getItem(key)?.trim().slice(0, 4000) ?? "";
  } catch {
    return "";
  }
}

export function FocusScratchpadTool({ onSavedNote }: { onSavedNote?: () => void }) {
  const { color, shape, space } = useTheme();
  const { userId } = useAuth();
  const adapters = usePlatformAdapters();
  const state = useSessionState();
  const library = useNotesLibrary();
  const spaces = useSpacesStore();
  const notice = useNotice();

  const storageKey = scratchpadStorageKey(
    userId,
    state.active?.clientKey ?? null,
    state.active?.questId ?? state.plan?.questId ?? null,
    state.active?.subjectId ?? state.plan?.subjectId ?? null
  );

  const [text, setText] = useState(() => getCurrentScratchpadExcerpt(adapters?.preferences, storageKey));
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setText(getCurrentScratchpadExcerpt(adapters?.preferences, storageKey));
  }, [adapters?.preferences, storageKey]);

  const updateText = (next: string) => {
    setText(next);
    try {
      adapters?.preferences.setItem(storageKey, next);
    } catch {
      // Ignore storage quota errors while typing.
    }
  };

  const saveToNotes = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      await library.ready();
      const subjectId = state.active?.subjectId ?? state.plan?.subjectId;
      const defaultTitle = state.active?.title ?? state.plan?.title ?? "Focus Scratchpad";
      const docId = await library.create({
        kind: "note",
        title: `${defaultTitle} — Notes`,
        ...(subjectId ? { subjectId: String(subjectId) } : {}),
      });
      const openDoc = await library.open(docId);
      try {
        const streamMeta = openDoc.descriptor().streams[0];
        if (streamMeta) {
          const yDoc = openDoc.stream(streamMeta.streamId);
          yDoc.transact(() => {
            const body = yDoc.getXmlFragment("body");
            for (const line of trimmed.split(/\n/)) {
              const p = new Y.XmlElement("paragraph");
              if (line.trim()) {
                const t = new Y.XmlText();
                t.insert(0, line);
                p.insert(0, [t]);
              }
              body.insert(body.length, [p]);
            }
          });
        }
        openDoc.setText(trimmed);
        await openDoc.flush();
      } finally {
        openDoc.release();
      }
      notice("Saved to your Notes library.");
      onSavedNote?.();
    } catch {
      notice("Could not save to Notes right now.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack gap="sm" flex={1} testID="focus-scratchpad-tool">
      <Row justify="space-between" align="center">
        <Segmented<"edit" | "preview">
          label="Scratchpad view"
          value={view}
          options={[{ value: "edit", label: "Write" }, { value: "preview", label: "Preview" }]}
          onChange={setView}
        />
        <Row gap="xs">
          <Button
            title={saving ? "Saving…" : "Save to Notes"}
            size="small"
            icon="notes"
            variant="ghost"
            disabled={saving || !text.trim()}
            onPress={() => void saveToNotes()}
          />
          <Button
            title="Notes"
            size="small"
            variant="ghost"
            onPress={() => {
              onSavedNote?.();
              spaces.select("workspace");
            }}
          />
        </Row>
      </Row>

      <Text variant="caption" tone="soft">
        Supports Markdown & LaTeX math ($a^2 + b^2 = c^2$). Private unless explicitly shared with Sylvie.
      </Text>

      {view === "edit" ? (
        <Stack flex={1}>
          <TextField
            label="Quick scratchpad"
            hideLabel
            multiline
            numberOfLines={12}
            placeholder="Jot down derivations, formulas, ideas, or reminders…"
            value={text}
            onChangeText={updateText}
          />
        </Stack>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{
            flex: 1,
            backgroundColor: color.sunken,
            borderRadius: shape.radius.md,
            borderWidth: 1,
            borderColor: color.line,
            padding: space.md,
          }}
          showsVerticalScrollIndicator={false}
        >
          {text.trim() ? (
            <RichText text={text} />
          ) : (
            <View style={{ paddingVertical: space.md }}>
              <Text variant="caption" tone="soft">Nothing written yet.</Text>
            </View>
          )}
        </ScrollView>
      )}
    </Stack>
  );
}
