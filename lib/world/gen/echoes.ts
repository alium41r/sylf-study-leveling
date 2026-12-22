/** The ten short stories left in stone around the world. Where each one stands belongs to its island. */
import type { Interactable, IslandId, PropPlacement, Rot } from "../contracts";

export const ECHOES: readonly { id: string; island: IslandId; title: string; text: string }[] = [
  {
    id: "echo-1",
    island: "dawnreach",
    title: "The first rope",
    text: "Before there were bridges, two neighbours tied a rope between their islands and promised to pull it each morning, so the other would know someone was there. The rope is long gone. The stone posts that held it are still warm where the sun finds them.",
  },
  {
    id: "echo-2",
    island: "dawnreach",
    title: "The golden tree",
    text: "Nobody planted it to be special. A child said they would water it every evening, and did, and later someone else said they would take over. The leaves turned gold in a year nobody remembers. It has been somebody's turn ever since.",
  },
  {
    id: "echo-3",
    island: "dawnreach",
    title: "A kept lamp",
    text: "The ferry keeper promised a lamp for late travellers. Some weeks nobody came at all. She lit it anyway, trimmed the wick, and went to bed. One foggy night a stranger saw it and steered home. He never learned her name, only that the lamp was lit.",
  },
  {
    id: "echo-4",
    island: "dawnreach",
    title: "When the islands drifted",
    text: "They did not break apart in a single night. A letter went unanswered, then a visit was put off, then a bridge was left unswept. The gaps grew slowly, the way gaps do. The old people say that is good news, because slow things can be walked back.",
  },
  {
    id: "echo-5",
    island: "home",
    title: "Empty ground",
    text: "Whoever stood here first had nothing but grass and a long view. They promised a friend there would be a seat for them one day. It took many seasons. The seat was crooked and the friend loved it, and sat there until the stars came out.",
  },
  {
    id: "echo-6",
    island: "library",
    title: "The borrowed book",
    text: "A traveller borrowed a book and said she would bring it back. Forty years passed. Her grandson climbed these stairs with it wrapped in cloth, a little worn, with a pressed flower inside. The librarian thanked him, stamped the card, and put the book on the nearest shelf.",
  },
  {
    id: "echo-7",
    island: "library",
    title: "Quiet company",
    text: "Two students agreed to meet at this table. Neither said much. One read about stars, the other mended a net. They came back the next week, and the one after. Later they could not say what they had learned from each other, only that it was plenty.",
  },
  {
    id: "echo-8",
    island: "market",
    title: "Weights and measures",
    text: "The baker kept an old stone as her measure for a pound. Over the years it wore a little light. She noticed, and gave every customer an extra crust until the new stone arrived. Some of them say the crust was the best part and miss it still.",
  },
  {
    id: "echo-9",
    island: "market",
    title: "The stall that waits",
    text: "A seed seller went to visit her sister and said she would be back by spring. She was late by three springs. Her neighbours dusted the cloth, swept the step, and kept her place. When she returned, nobody made a speech. Someone simply handed her the kettle.",
  },
  {
    id: "echo-10",
    island: "library",
    title: "Halfway down",
    text: "These stairs were built by people who could only spare an afternoon each. None of them finished more than a few steps. Some steps are a finger wider than others. If you go slowly you can feel where one pair of hands stopped and another began.",
  },
];

/** One echo's stone and the spot where it can be read, standing at (x, y, z). */
export function echoAt(id: string, x: number, y: number, z: number, rot: Rot = 0): { prop: PropPlacement; interactable: Interactable } {
  const echo = ECHOES.find((entry) => entry.id === id);
  if (!echo) throw new Error(`Unknown echo ${id}`);
  return {
    prop: { id: `stone-${id}`, kind: "echo-stone", x, y, z, rot },
    interactable: { id, kind: "echo", x, y, z, radius: 2, prompt: "Read the echo", title: echo.title, text: echo.text },
  };
}
