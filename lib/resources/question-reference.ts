// Which question a student means in a message such as "can you help me solve question 2", "q3 b ii" or "2(b)", so the Focus page
// can show Sylvie that question from the paper or worksheet open beside her. Pure and subject-free: it reads the words, not the paper.

export interface QuestionReference {
  /** The printed question number, or null when the message points at what is on screen ("this question", "part (c)"). */
  number: number | null;
  /** The part and sub-part, lowercase: ["b", "ii"] for 3(b)(ii). */
  parts: string[];
  /** The message points at what is open now ("this question", "this page"). */
  here: boolean;
}

const ROMAN = "(?:viii|vii|vi|iv|ix|iii|ii|i|v|x)";
// After a number: a part written (b), glued to it (3b), or set off by a space (q 3 b). A bare "a" after a space is a word, so it
// counts only when nothing follows it.
const PART = new RegExp(
  `^(?:\\s*\\(\\s*([a-h])\\s*\\)|([a-h])(?![a-z])|\\s+([b-h])(?![a-z])|\\s+(a)(?=\\s*(?:$|[.,;:?!])))` +
    `(?:\\s*\\(?\\s*(${ROMAN})\\s*\\)?(?![a-z]))?`,
  "i",
);
const NUMBERED = /\b(?:question|questions|qn|ques|q|number)\s*\.?\s*#?\s*(\d{1,2})(?!\d|\.\d|[a-z]{2,})/gi;
const BARE_PART = /\b(\d{1,2})\s*\(\s*([a-h])\s*\)/;
const HERE = /\b(?:this|the\s+current|the\s+open)\s+(?:question|page|problem|diagram|graph|figure|one)\b|\bthe\s+(?:question|page)\s+(?:here|on\s+(?:my\s+)?screen|i(?:'m|\s+am)\s+(?:on|looking\s+at))\b/i;
const PART_ONLY = new RegExp(`\\bpart\\s*(?:\\(\\s*([a-h])\\s*\\)|([a-h])(?![a-z]))(?:\\s*\\(?\\s*(${ROMAN})\\s*\\)?(?![a-z]))?`, "i");

function partsAfter(text: string): string[] {
  const m = PART.exec(text);
  if (!m) return [];
  const letter = (m[1] ?? m[2] ?? m[3] ?? m[4]).toLowerCase();
  return m[5] ? [letter, m[5].toLowerCase()] : [letter];
}

/** The question a message asks about, or null when it names none. */
export function parseQuestionReference(message: string): QuestionReference | null {
  const text = message.slice(0, 600);
  const numbered = [...text.matchAll(NUMBERED)][0];
  if (numbered) {
    const number = Number(numbered[1]);
    if (number >= 1) return { number, parts: partsAfter(text.slice(numbered.index + numbered[0].length)), here: false };
  }
  const bare = BARE_PART.exec(text);
  if (bare) {
    const after = text.slice(bare.index + bare[0].length);
    const sub = new RegExp(`^\\s*\\(\\s*(${ROMAN})\\s*\\)`, "i").exec(after);
    return { number: Number(bare[1]), parts: sub ? [bare[2].toLowerCase(), sub[1].toLowerCase()] : [bare[2].toLowerCase()], here: false };
  }
  if (HERE.test(text)) return { number: null, parts: [], here: true };
  const part = PART_ONLY.exec(text);
  if (part) { const letter = (part[1] ?? part[2]).toLowerCase(); return { number: null, parts: part[3] ? [letter, part[3].toLowerCase()] : [letter], here: false }; }
  return null;
}

/** "3", "3(b)", "3(b)(ii)": how the question bank labels a part. Null when the reference has no number. */
export function referenceLabel(reference: QuestionReference): string | null {
  if (reference.number === null) return null;
  return `${reference.number}${reference.parts.map((p) => `(${p})`).join("")}`;
}

/** A short name for what is attached: "Q3(b)(ii)". */
export function referenceShortName(reference: QuestionReference): string {
  const label = referenceLabel(reference);
  return label ? `Q${label}` : "This page";
}
