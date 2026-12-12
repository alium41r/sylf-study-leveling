// Which Sylvie chat this visit is in. Kept in sessionStorage, so it lasts while Sylf stays open (moving between pages keeps the
// chat) and is gone when the site is closed; a new day also starts a new chat. Earlier chats stay in Archives.

const KEY = "sylvie_visit_chat";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const today = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
const store = (): Store | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

/** The chat this visit was in, if it was today. */
export function visitChat(now = new Date(), storage: Store | null = store()): number | null {
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? "null") as { id?: unknown; day?: unknown } | null;
    return saved && typeof saved.id === "number" && saved.day === today(now) ? saved.id : null;
  } catch {
    return null;
  }
}

/** Remembers the chat for the rest of this visit; null forgets it (a new chat). */
export function rememberVisitChat(id: number | null, now = new Date(), storage: Store | null = store()): void {
  try {
    if (id === null) storage?.removeItem(KEY);
    else storage?.setItem(KEY, JSON.stringify({ id, day: today(now) }));
  } catch {
    // Private browsing without storage: every visit to Sylvie starts a new chat.
  }
}
