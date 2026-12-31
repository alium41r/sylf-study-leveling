/** Whose channels a person's browser should listen to, and what their own privacy lets it say. */
import "server-only";
import { prisma } from "@/lib/prisma";

/** Each friend is one channel on one connection, so there is a ceiling. */
export const COMPANY_LIMIT = 60;

export async function loadCompany(userId: number) {
  const [privacy, friends] = await Promise.all([
    prisma.userPrivacy.findUnique({ where: { userId }, select: { showOnlineStatus: true, showCurrentSession: true } }),
    prisma.user.findMany({
      where: {
        id: { not: userId },
        // A friendship is one row, written from either side.
        OR: [{ friendshipsAsUser: { some: { friendId: userId } } }, { friendshipsAsFriend: { some: { userId } } }],
        blockedUsers: { none: { blockedId: userId } },
        blockedByUsers: { none: { userId } },
      },
      select: { id: true, name: true, username: true },
      orderBy: { lastSeenAt: { sort: "desc", nulls: "last" } },
      take: COMPANY_LIMIT,
    }),
  ]);
  return {
    me: {
      id: userId,
      share: { online: privacy?.showOnlineStatus !== "PRIVATE", session: privacy?.showCurrentSession !== "PRIVATE" },
    },
    friends: friends.map((friend) => ({ id: friend.id, name: friend.name || friend.username })),
  };
}
