"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useFocusParty } from "../focus-party/FocusPartyContext";
import { useSafeUser } from "../focus-party/focus-room-hooks";
import { useStudyRoomMessages, type UseStudyRoomMessagesResult } from "./useStudyRoomMessages";

interface SharedRoomMessages {
  partyId: number;
  value: UseStudyRoomMessagesResult;
}

const StudyRoomMessagesContext = createContext<SharedRoomMessages | null>(null);

function ActiveProvider({
  partyId,
  user,
  children,
}: {
  partyId: number;
  user: { id: number; username: string; name: string | null; avatarUrl: string | null };
  children: ReactNode;
}) {
  const { party } = useFocusParty({ subscribeClock: false });
  const value = useStudyRoomMessages(partyId, user, party?.members ?? []);
  return <StudyRoomMessagesContext.Provider value={{ partyId, value }}>{children}</StudyRoomMessagesContext.Provider>;
}

/** Runs the room-chat hook once so every chat view shares messages, polling and unread. */
export function StudyRoomMessagesProvider({ children }: { children: ReactNode }) {
  const { party } = useFocusParty({ subscribeClock: false });
  const user = useSafeUser();
  if (!party || !user) return <>{children}</>;
  return (
    <ActiveProvider
      partyId={party.party.id}
      user={{ id: user.id, username: user.username, name: user.name ?? null, avatarUrl: user.avatarUrl ?? null }}
    >
      {children}
    </ActiveProvider>
  );
}

/** The shared state for this room, or null when rendered outside the provider. */
export function useSharedStudyRoomMessages(partyId: number): UseStudyRoomMessagesResult | null {
  const shared = useContext(StudyRoomMessagesContext);
  return shared && shared.partyId === partyId ? shared.value : null;
}
