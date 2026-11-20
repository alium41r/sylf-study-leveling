// Focus's reads: the background catalog (public), the person's own background preference (account-wide),
// custom uploaded backgrounds, server-verified Sylvie study reference, and session XP receipts.
import { z } from "zod";
import type { BackendClient } from "./client";
import { userFocusBackgroundSchema, type SylvieFocus } from "./contracts";
import { appendFile, type PickedFile } from "./files";

const backgroundSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  publicUrl: z.string(),
  focalX: z.number().nullable().optional(),
  focalY: z.number().nullable().optional(),
  timerPosition: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
}).loose();
export const backgroundCatalogSchema = z.object({
  categories: z.array(z.object({
    id: z.number().int(),
    slug: z.string(),
    name: z.string(),
    backgrounds: z.array(backgroundSchema),
  }).loose()),
});
export type FocusBackground = z.infer<typeof backgroundSchema>;
export type BackgroundCatalog = z.infer<typeof backgroundCatalogSchema>;
export const backgroundPreferenceSchema = z.object({
  initialized: z.boolean().optional(),
  source: z.string().optional(),
  backgroundId: z.number().int().nullable().optional(),
  version: z.number().optional(),
  categorySlug: z.string().optional(),
  isClassic: z.boolean().optional(),
  customBackground: userFocusBackgroundSchema.nullable().optional(),
}).loose();
export type BackgroundPreference = z.infer<typeof backgroundPreferenceSchema>;

export const userBackgroundLibrarySchema = z.object({
  backgrounds: z.array(userFocusBackgroundSchema),
  quota: z.object({ used: z.number().int(), max: z.number().int() }).optional(),
}).loose();
export type UserBackgroundLibrary = z.infer<typeof userBackgroundLibrarySchema>;

export const userBackgroundSingleSchema = z.object({
  background: userFocusBackgroundSchema,
}).loose();

export const refreshedBackgroundUrlSchema = z.object({
  signedUrl: z.string().nullable().optional(),
  signedUrlExpiresAt: z.string().optional(),
}).loose();

const studyReferenceSchema = z.object({
  subject: z.string().optional(),
  quest: z.object({
    title: z.string().optional(), description: z.string().optional(), status: z.string(), topic: z.string().optional(),
    objectives: z.string().optional(), elapsedSeconds: z.number(), plannedMinutes: z.number(),
  }).optional(),
  goal: z.object({
    title: z.string().optional(), description: z.string().optional(), status: z.string(), due: z.string().optional(),
    completedQuests: z.number(), totalQuests: z.number(), upcomingObjectives: z.array(z.string()),
  }).optional(),
});
export type StudyReference = z.infer<typeof studyReferenceSchema>;

const receiptSchema = z.object({ id: z.number().int(), durationSeconds: z.number(), breakSeconds: z.number(), endedAt: z.string().nullable(), xp: z.number() });

export const imageProxyPath = (source: "official" | "custom", id: number): string =>
  source === "custom" ? `/api/user/focus-backgrounds/${id}/image` : `/api/focus-backgrounds/${id}/image`;

export function createFocusReads(client: BackendClient) {
  return {
    studyReference: (selection: SylvieFocus, signal: AbortSignal) => {
      const params = new URLSearchParams();
      for (const [key, id] of Object.entries(selection)) if (id != null) params.set(key, String(id));
      return client.get(`/api/system-messages/chat/focus?${params}`, z.object({ reference: studyReferenceSchema }), { signal });
    },
    receipt: (id: number, signal: AbortSignal) => client.get(`/api/sessions?id=${id}&receipt=1`, receiptSchema, { signal }),
    backgrounds: (signal: AbortSignal) => client.get("/api/focus-backgrounds", backgroundCatalogSchema, { signal }),
    backgroundPreference: (signal: AbortSignal) => client.get("/api/focus-backgrounds/preference", backgroundPreferenceSchema, { signal }),
    /** Null is Sylf's own plain ground. Kept for backward compatibility. */
    chooseBackground: (backgroundId: number | null) =>
      client.send("PATCH", "/api/focus-backgrounds/preference", { body: { source: backgroundId === null ? "classic" : "official", backgroundId } }),
    choosePreference: (input: { source: "classic" | "official" | "custom"; backgroundId: number | null }) =>
      client.send("PATCH", "/api/focus-backgrounds/preference", {
        body: { source: input.source, backgroundId: input.source === "classic" ? null : input.backgroundId },
      }),
    customBackgrounds: (signal: AbortSignal) => client.get("/api/user/focus-backgrounds", userBackgroundLibrarySchema, { signal }),
    uploadCustomBackground: (input: {
      file: PickedFile;
      name: string;
      focalX?: number;
      focalY?: number;
      timerPosition?: string;
      layoutKey?: string;
    }) => {
      const form = new FormData();
      appendFile(form, "file", input.file);
      form.set("name", input.name);
      if (input.focalX !== undefined) form.set("focalX", String(input.focalX));
      if (input.focalY !== undefined) form.set("focalY", String(input.focalY));
      if (input.timerPosition) form.set("timerPosition", input.timerPosition);
      if (input.layoutKey) form.set("layoutKey", input.layoutKey);
      return client.upload("/api/user/focus-backgrounds", form, { schema: userBackgroundSingleSchema });
    },
    updateCustomBackground: (
      id: number,
      patch: { name?: string; focalX?: number; focalY?: number; timerPosition?: string; layoutKey?: string }
    ) => client.send("PATCH", `/api/user/focus-backgrounds/${id}`, { body: patch, schema: userBackgroundSingleSchema }),
    deleteCustomBackground: (id: number) => client.send("DELETE", `/api/user/focus-backgrounds/${id}`),
    refreshBackgroundUrl: (backgroundId: number) =>
      client.send("POST", "/api/focus-backgrounds/preference/refresh-signed-url", {
        body: { backgroundId },
        schema: refreshedBackgroundUrlSchema,
      }),
    imageProxyPath,
  };
}
