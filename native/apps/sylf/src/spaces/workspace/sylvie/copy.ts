// Copying a card's Markdown. The phone and tablet build has no clipboard module yet, so the card menu leaves Copy out there.
export const canCopy = false;
export async function copyText(text: string): Promise<boolean> { return text.length < 0; }
