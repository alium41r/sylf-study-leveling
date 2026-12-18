import type { StudyRoomScopeFields } from "@/lib/study-rooms/contracts";

/** The place a study room belongs to, so Back/Leave return there. */
export function roomOriginHref(scope: Partial<StudyRoomScopeFields> | null | undefined): string {
  if (!scope) return "/social?tab=party";
  if ((scope.kind === "DM" || scope.kind === "GROUP") && scope.conversationId != null) {
    return `/social?chat=${scope.conversationId}`;
  }
  if (scope.kind === "SERVER" && scope.serverId) {
    const channel = scope.channelId ? `&channel=${encodeURIComponent(scope.channelId)}` : "";
    return `/social?server=${encodeURIComponent(scope.serverId)}${channel}`;
  }
  return "/social?tab=party";
}
