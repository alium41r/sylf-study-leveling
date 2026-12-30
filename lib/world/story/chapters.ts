/** The Unwritten Book: seven chapters, then a page for every rank after that. */
import type { Chapter, StoryLine } from "./types";

/** The words on the book's first page before anything else has been written. */
export const FIRST_PAGE = "I kept the lamp lit as long as I could. It's your turn.";
export const PROMISE_LIMIT = 160;
export const LETTER_LIMIT = 800;

/** Told once, the first time anyone arrives. */
export const ARRIVAL: readonly StoryLine[] = [
  { by: "note", text: "One lamp is still burning under the tree. Someone has left a book beside it. The name on the cover is {name}." },
  { by: "book", text: FIRST_PAGE },
  { by: "note", text: "The rest of the pages are blank. The handwriting is yours." },
  {
    by: "sylvie",
    text: "You came. I had started to wonder.",
    replies: [
      { say: "Who are you?", answer: "Sylvie. You know me from the other side of the page. In here I look after the lamp." },
      { say: "Did I write this?", answer: "It does look like your writing. I would rather not guess about the rest." },
    ],
  },
  { by: "sylvie", text: "These islands were one land once. The tree held them together. It shines when somebody gives real time to a thing they said they would do." },
  { by: "sylvie", text: "Someone kept all of it in that book. Then the pages went blank, the lamps went out, and the islands began to drift." },
  { by: "sylvie", text: "There is one rule. The book only writes while you study. Not in here, out there, at your desk. Words cost time. Real time." },
  { by: "sylvie", text: "So, before anything else. What did you come here to become?" },
];

export const CHAPTERS: readonly Chapter[] = [
  {
    number: 1,
    title: "The lit lamp",
    level: 1,
    about: "A book with your name on it, and one lamp still burning.",
    open: [
      { by: "sylvie", text: "Good. It is written down now, so it is a promise. The tree heard you, too. Look up." },
      { by: "sylvie", text: "Your own island is across the west bridge. Someone has been asleep there, waiting for you to turn up." },
    ],
    tasks: [
      { id: "promise", kind: "deed", need: 1, label: "Write your promise", hint: "Open the Book under the golden tree.", at: { island: "dawnreach", x: 1, z: -23 } },
      { id: "cross-home", kind: "deed", need: 1, label: "Cross to your island", hint: "Follow the west bridge.", at: { island: "home" } },
      { id: "greet-pet", kind: "deed", need: 1, label: "Meet {pet}", hint: "Stand close and press E.", at: { island: "home" } },
      { id: "study", kind: "study", need: 25, label: "Study for 25 minutes", hint: "Use Sylf's timer. The book writes while you work." },
    ],
    close: [
      { by: "note", text: "Ink has come up through the paper, as if it had been there all along." },
      { by: "sylvie", text: "There. Your first page. It took twenty five minutes, and nobody can take it out again." },
      { by: "sylvie", text: "And see, the lamps on the steps are lit. The tree always starts with the ones nearest you." },
    ],
    page: [
      "{name} arrived at dusk, when there was one lamp left. The book was where it had been left, and it was still warm.",
      "Asked what they had come to become, they thought about it for a while, and then wrote it down: {promise}",
      "Then they went and did twenty five minutes of it, which is how every page in this book begins.",
    ],
    keepsake: { id: "lamp-wick", name: "A trimmed wick", text: "From the lamp that was burning when you arrived. Someone cut it very neatly." },
    reward: { xp: 125, sylph: 500, bag: { earth: 120, timber: 100 }, items: ["prop:pet-bed"] },
  },
  {
    number: 2,
    title: "A place to come back to",
    level: 3,
    about: "The book describes a cottage nobody has built.",
    open: [
      { by: "note", text: "A new page has appeared. It describes your cottage, down to the crack in the chimney. You have not built a cottage." },
      { by: "sylvie", text: "It does that sometimes. It gets ahead of itself." },
      {
        by: "sylvie",
        text: "You could always build a different one, to spite it.",
        replies: [
          { say: "Can the book be wrong?", answer: "It never has been. I would not let that stop you." },
          { say: "I like the cottage.", answer: "So do I. I have always thought the porch was the best part." },
        ],
      },
      { by: "sylvie", text: "What you earn at your desk buys timber and stone on Market Isle. Tell the merchant I sent you. He will charge you the same." },
    ],
    tasks: [
      { id: "buy-material", kind: "deed", need: 1, label: "Buy building materials", hint: "Visit the merchant on Market Isle, or press K.", at: { island: "market" } },
      { id: "starter-cottage", kind: "deed", need: 1, label: "Build the cottage", hint: "On your island, press B and choose it under Blueprints.", at: { island: "home" } },
      { id: "pet-bed", kind: "deed", need: 1, label: "Give {pet} a bed", hint: "Place the pet bed. It is yours already, under Objects.", at: { island: "home" } },
      { id: "quest", kind: "quests", need: 1, label: "Complete a Sylf quest", hint: "Any quest with at least ten minutes of study." },
    ],
    close: [
      { by: "sylvie", text: "Go and look at the chimney." },
      { by: "note", text: "There is a crack in it. It is exactly where the page said it would be." },
      { by: "sylvie", text: "People think you need somewhere to go. Mostly you need somewhere to come back to. It makes the going easier." },
    ],
    page: [
      "The cottage went up in an ordinary week. It has a porch, a dormer, and a crack in the chimney that lets out a thread of smoke shaped like a question.",
      "{pet} chose the warm side of the floor and has not discussed it since.",
      "It is not a grand house. It is only the place {name} comes back to, and that turned out to be the point of it.",
    ],
    keepsake: { id: "door-key", name: "A door key", text: "It fits your cottage. It was already worn smooth when you got it." },
    reward: { xp: 200, sylph: 1000, bag: { timber: 120, stone: 80, lumen: 4 } },
  },
  {
    number: 3,
    title: "The borrowed key",
    level: 6,
    about: "Every book in the Library stops on the same day.",
    open: [
      { by: "sylvie", text: "Have you been down to the Library? Take a book off the shelf, any one. Turn to the end." },
      { by: "note", text: "They all stop in the middle of a line, on the same date. It is the day you first opened Sylf." },
      { by: "sylvie", text: "The librarian used to say that a story does not stop. It waits for whoever is meant to carry it on." },
      { by: "sylvie", text: "The stones with writing on them are older than the books. Read a few. And take a job while you are down there. People tell you more when you are useful." },
    ],
    tasks: [
      { id: "visit-library", kind: "deed", need: 1, label: "Visit the Library", hint: "Take the southwest stairs down.", at: { island: "library" } },
      { id: "echoes", kind: "echoes", need: 3, label: "Find 3 echoes", hint: "Look for the small standing stones." },
      { id: "take-job", kind: "deed", need: 1, label: "Take a job", hint: "The merchant keeps the list, under Jobs.", at: { island: "market" } },
      { id: "study", kind: "study", need: 120, label: "Study for 2 hours", hint: "In as many sittings as you like." },
    ],
    close: [
      { by: "note", text: "On the nearest shelf, one of the unfinished books has a new line in it. It is about a person reading an unfinished book." },
      { by: "sylvie", text: "You see? Only a line. But it was stuck for a very long time." },
      {
        by: "sylvie",
        text: "The echoes are promises. Small ones, mostly. Somebody said they would do a thing, and then they did it.",
        replies: [
          { say: "Whose promises?", answer: "Everybody's. The islands are made of them. That is why they float." },
          { say: "Who wrote the book?", answer: "The one who kept the lamp. We will get to that. Not yet." },
        ],
      },
    ],
    page: [
      "Every book in the Library had stopped on the same date, the way clocks stop in stories. {name} looked it up, and it was the day they had begun.",
      "They read three stones and the ends of a great many books, and studied for two hours in between, which the books seemed to like.",
      "By evening one of them had gone on by a single line. Nobody touched it. It just needed company.",
    ],
    keepsake: { id: "library-card", name: "A library card", text: "Stamped once, a long time ago, under your name." },
    reward: { xp: 400, sylph: 1500, bag: { timber: 200, lumen: 8 } },
  },
  {
    number: 4,
    title: "The lamp across the wind",
    level: 10,
    about: "A light on an islet where nobody lives.",
    open: [
      { by: "sylvie", text: "Did you see it last night? Off the edge, out past the wind. A lamp." },
      { by: "sylvie", text: "I did not light it. I light all of them." },
      { by: "sylvie", text: "You will have to glide. Jump from somewhere high and hold on. The wind knows the way better than you do." },
      { by: "sylvie", text: "Go on different days, if you can. That lamp was kept by someone who came back. It never had much time for people who only came once." },
    ],
    tasks: [
      { id: "far-lamp", kind: "deed", need: 1, label: "Reach the far lamp", hint: "Jump from a height, then hold Space to glide.", at: { island: "dawnreach" } },
      { id: "days", kind: "days", need: 3, label: "Study on 3 different days", hint: "At least ten minutes each day. They need not be in a row." },
    ],
    close: [
      { by: "note", text: "The glass is clean and the oil is fresh. Scratched underneath, where nobody would look: third day. Keep going." },
      { by: "sylvie", text: "What did it say?" },
      {
        by: "sylvie",
        text: "Whose writing was it?",
        replies: [
          { say: "Mine.", answer: "Yes. I thought it might be." },
          { say: "I could not tell.", answer: "That is all right. You will." },
        ],
      },
    ],
    page: [
      "There was a lamp out past the wind that nobody admitted to lighting. {name} glided over to it and found it filled and trimmed.",
      "One good day is weather. Three is the start of a climate. {name} came back, and came back, and came back.",
      "Under the lamp somebody had scratched a few words of encouragement. It was an unusual thing to find in one's own handwriting.",
    ],
    keepsake: { id: "blue-glass", name: "A piece of blue glass", text: "From the far lamp. Hold it up, and the sea of cloud looks close enough to walk on." },
    reward: { xp: 500, sylph: 2500, bag: { stone: 200, lumen: 12 } },
  },
  {
    number: 5,
    title: "The page that was wrong",
    level: 15,
    about: "The book says you gave up.",
    draft: "One day {name} closed the book and did not open it again. There was no reason, only a tired week and then another. The tree went dark soon after. Nobody was surprised.",
    open: [
      { by: "note", text: "The lamps have gone out, and the tree as well. Only the Library still has a light on. There is a page in the book you have not seen before." },
      { by: "book", text: "One day {name} closed the book and did not open it again. There was no reason, only a tired week and then another. The tree went dark soon after. Nobody was surprised." },
      { by: "sylvie", text: "I hoped you would not find that one yet." },
      {
        by: "sylvie",
        text: "It has always been in there. I have never known the book to be wrong.",
        replies: [
          { say: "It is wrong this time.", answer: "Then show it. It does not listen to anything you say. It only listens to what you do." },
          { say: "What if it is right?", answer: "Then you would not be standing here asking. Sit down and do the next small thing. I will be by the tree." },
        ],
      },
    ],
    tasks: [
      { id: "quests", kind: "quests", need: 5, label: "Complete 5 Sylf quests", hint: "Each with at least ten minutes of study." },
      { id: "study", kind: "study", need: 300, label: "Study for 5 hours", hint: "The page changes as you go. Look at it now and then." },
    ],
    close: [
      { by: "note", text: "The ink is moving. One word lifts off the paper, then the next, like birds leaving a wire." },
      { by: "book", text: "One day {name} was tired, and opened the book anyway." },
      { by: "sylvie", text: "It changed. In all this time, it has never once changed." },
      { by: "sylvie", text: "Look up. Please look up, I want you to see it." },
    ],
    page: [
      "There was a page here once that said {name} gave up. It was a well written page, and quite sure of itself.",
      "{name} read it to the end, put the book down open, and did the next small thing, and then five hours of small things.",
      "One day {name} was tired, and opened the book anyway. That is the whole of the page now. The tree came back that night, brighter than before.",
    ],
    keepsake: { id: "lifted-word", name: "The word that lifted off", text: "It was the last one to leave the page. It says \"nobody\". You keep it in a small jar." },
    reward: { xp: 1000, sylph: 4000, bag: { earth: 300, timber: 250, stone: 200, lumen: 20 } },
  },
  {
    number: 6,
    title: "What Sylvie knew",
    level: 20,
    about: "She has met you before.",
    open: [
      { by: "sylvie", text: "I have not been honest with you. I have not lied, but I have been very careful, and that is not the same as honest." },
      { by: "sylvie", text: "When you arrived I said I had started to wonder. That was not the first time we had met." },
      {
        by: "sylvie",
        text: "You told me not to say.",
        replies: [
          { say: "When did I tell you that?", answer: "You have not yet. That is what makes it so awkward." },
          { say: "Then why say it now?", answer: "Because the page changed. I think that means I am allowed to be brave as well." },
        ],
      },
      { by: "sylvie", text: "Find the rest of the echoes. Read all ten, properly. Then ask me who the Keeper was, and I will tell you." },
    ],
    tasks: [
      { id: "echoes", kind: "echoes", need: 10, label: "Find all 10 echoes", hint: "The Book shows how many are left on each island." },
      { id: "jobs", kind: "jobs", need: 2, label: "Finish 2 jobs", hint: "Take them from the merchant, one at a time.", at: { island: "market" } },
    ],
    close: [
      { by: "sylvie", text: "Ten people who said they would, and did. A rope, a tree, a lamp, a chair. None of them were remarkable. That is what I wanted you to notice." },
      { by: "sylvie", text: "I used to be one of them. I was a promise somebody made about a lamp. They kept it for so long that I learned to talk." },
      {
        by: "sylvie",
        text: "You were going to ask me about the Keeper.",
        replies: [
          { say: "Who was it?", answer: "You have seen the handwriting. You have known since the first page." },
          { say: "I think I know.", answer: "I think you do, too." },
        ],
      },
    ],
    page: [
      "The tenth stone was no grander than the first. {name} read it twice and then sat down beside it for a while.",
      "Sylvie said she had begun as a promise about a lamp. {name} asked who had made it. She looked at them for a long time, very fondly, and did not answer.",
      "It is a strange thing, to be recognised by someone you are only just getting to know.",
    ],
    keepsake: { id: "star-pin", name: "A star from her hood", text: "\"I have others,\" said Sylvie. She has not." },
    reward: { xp: 900, sylph: 5000, bag: { lumen: 30 }, items: ["wear:cape-night"] },
  },
  {
    number: 7,
    title: "The last page",
    level: 25,
    about: "One page left, and it is yours to write.",
    open: [
      { by: "sylvie", text: "There is one blank page. I cannot help you with it, and the book will not do it by itself." },
      { by: "sylvie", text: "There was never another Keeper. There was only ever you, a little further on." },
      { by: "sylvie", text: "One evening you will finish. You will be tired, and rather pleased, and you will think of the person who walked in on the first day with nothing written down. You will want to leave a light on for them." },
      { by: "sylvie", text: "So write to them. They are going to need it, and you are the only one who knows what to say." },
    ],
    tasks: [
      { id: "study", kind: "study", need: 480, label: "Study for 8 hours", hint: "The last stretch. Take as many days as you need." },
      { id: "letter", kind: "deed", need: 1, label: "Write to who you were", hint: "Open the Book at the last page." },
      { id: "set-book", kind: "deed", need: 1, label: "Leave the book under the lamp", hint: "Carry it back to the golden tree.", at: { island: "dawnreach", x: 1, z: -23 } },
    ],
    close: [
      { by: "note", text: "You trim the wick and set the book down where you found it. On the first page, in your best handwriting, you write a line for whoever comes next." },
      { by: "book", text: FIRST_PAGE },
      { by: "sylvie", text: "On the first day I asked what you came here to become. This is what you said." },
      { by: "book", text: "{promise}" },
      { by: "sylvie", text: "They will be here soon. They always look so surprised about the name." },
      { by: "sylvie", text: "Go on. There are more blank pages at the back. There always are." },
    ],
    page: [
      "{name} finished on an evening much like the first, and left the lamp lit.",
      "They had once written down what they wanted to become: {promise} They read it again and could not say on which day it had started to be true.",
      "The person you are working to become has been here all along, keeping a light on for you. Now you know who it was.",
    ],
    keepsake: { id: "keepers-lamp", name: "The Keeper's lamp", text: "Yours. It always was." },
    reward: { xp: 2000, sylph: 10000, bag: { earth: 600, timber: 500, stone: 400, lumen: 60 }, items: ["wear:hood-keeper", "prop:keeper-lamp"] },
  },
];

/** After the last chapter, each new rank writes one more page. Ranks are the display names in `lib/game-engine.ts`. */
export const RANK_PAGES: readonly { rank: string; title: string; page: string; keepsake: { id: string; name: string; text: string } }[] = [
  {
    rank: "B",
    title: "More pages at the back",
    page: "{name} had supposed the book was finished. It had only been getting its breath. The new page smelled of rain and fresh paper, and it said: go on, then.",
    keepsake: { id: "rain-page", name: "A page that smells of rain", text: "Blank on both sides. It is still the best one in the book." },
  },
  {
    rank: "A",
    title: "Someone else's lamp",
    page: "On the way home {name} passed a lamp that belonged to nobody in particular and trimmed it, out of habit. This is how most lamps are kept.",
    keepsake: { id: "small-scissors", name: "Small scissors", text: "For wicks. The handles have shaped themselves to your fingers." },
  },
  {
    rank: "S",
    title: "The view from the roots",
    page: "People ask {name} what it is like at the top of the tree. {name} says they would not know. They have always worked at the bottom of it, where the water goes in.",
    keepsake: { id: "gold-leaf", name: "A gold leaf", text: "It fell on the day you were not looking. It has not faded." },
  },
  {
    rank: "NATIONAL",
    title: "The islands, closer",
    page: "The gap by the west bridge has narrowed by the width of a hand. Nobody measured it but {name}, who measures it every year, and is in no hurry.",
    keepsake: { id: "knotted-rope", name: "A length of rope", text: "Tied at one end. The other end is across the water, and someone pulls it each morning." },
  },
  {
    rank: "MONARCH",
    title: "A warm lamp",
    page: "A stranger came up the steps at dusk, looking lost, and stopped at the book with their name on it. {name} watched from under the tree, and did not say a word, and was very glad.",
    keepsake: { id: "second-lamp", name: "A second lamp", text: "For someone else. You will know when." },
  },
];
