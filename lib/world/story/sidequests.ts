/** Short stories bought once from the merchant. Each needs some real study, and each leaves something money cannot buy. */
import type { SideQuest } from "./types";

export const SIDE_QUESTS: readonly SideQuest[] = [
  {
    id: "lost-mitten",
    title: "The lost mitten",
    about: "Somebody on the notice board is short of one mitten, and it is getting cold.",
    price: 300,
    level: 1,
    begin: "The notice says: LOST, one mitten, red, left hand. The right one is pinned beside it, so that people will know what to look for. It is a very small mitten.",
    tasks: [{ id: "study", kind: "study", need: 60, label: "Study for 1 hour", hint: "Keep an eye out while you walk home." }],
    end: "It was in the fork of the oldest cherry tree, where somebody tall had put it so that it would not be trodden on. You pin it next to the other one. By morning both are gone, and there is a scarf in their place, the same red, with your name on a scrap of paper.",
    reward: { xp: 150, sylph: 450, items: ["wear:scarf-red"] },
  },
  {
    id: "round-cat",
    title: "A very round cat",
    about: "A child has drawn a cat. Nobody has seen the cat.",
    price: 1200,
    level: 4,
    begin: "The drawing on the notice board has been updated. It now says: he is REAL and he is this BIG. The merchant says he has never seen a cat on these islands. He says it a little too quickly.",
    tasks: [
      { id: "study", kind: "study", need: 150, label: "Study for 2 and a half hours", hint: "Cats come to people who sit still." },
      { id: "days", kind: "days", need: 2, label: "On 2 different days", hint: "At least ten minutes each day." },
    ],
    end: "On the second day you look up from your work, and there is a cat on the sill. He is exactly that big. He watches you finish the page, approves of it, and leaves. You tell the child, who is not at all surprised, and who gives you a woollen hat with ears on it.",
    reward: { xp: 350, sylph: 1800, items: ["wear:hat-cat"] },
  },
  {
    id: "late-seeds",
    title: "Back by spring",
    about: "The seed seller has gone to see her sister again. Someone should water things.",
    price: 2500,
    level: 8,
    begin: "The key is under the third pot, as it always is. The list says: a little every day, not a lot at once. They can tell the difference, and so can you.",
    tasks: [{ id: "days", kind: "days", need: 5, label: "Study on 5 different days", hint: "At least ten minutes each day. A little is enough." }],
    end: "She comes back on the sixth day, which is early for her. Everything is alive, and one thing that was not supposed to flower has flowered. She gives you her second best hat, the straw one, and says you have the hands for it. She means the patience.",
    reward: { xp: 500, sylph: 3750, bag: { earth: 300 }, items: ["wear:hat-straw"] },
  },
  {
    id: "stopped-clock",
    title: "The stopped clock",
    about: "The Library's clock stopped long ago, and nobody will say when.",
    price: 6000,
    level: 14,
    begin: "The clock is not broken. The librarian opens the back to show you: every wheel is clean and wound. It stopped, she says, because nobody was using the time. It is a very principled clock.",
    tasks: [
      { id: "study", kind: "study", need: 600, label: "Study for 10 hours", hint: "The clock is listening." },
      { id: "quests", kind: "quests", need: 3, label: "Complete 3 Sylf quests", hint: "Each with at least ten minutes of study." },
    ],
    end: "Somewhere in the tenth hour, you hear it tick. It does not strike, or make any fuss. It simply takes up where it left off, like someone coming back into a room. The librarian takes a cape from the hook behind the door. It has been hanging there since the clock stopped, she says, waiting for somebody to need it.",
    reward: { xp: 1200, sylph: 9000, bag: { lumen: 20 }, items: ["wear:cape-dusk"] },
  },
];
