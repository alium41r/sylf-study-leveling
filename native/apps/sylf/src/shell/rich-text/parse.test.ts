import { describe, expect, it } from "vitest";
import { hasMath, parseInline, parseRichText, safeHref } from "./parse";

describe("parseInline", () => {
  it("reads bold, italic, code and maths", () => {
    expect(parseInline("a **b** *c* `d` $e$")).toEqual([
      { kind: "text", text: "a " }, { kind: "bold", text: "b" }, { kind: "text", text: " " }, { kind: "italic", text: "c" }, { kind: "text", text: " " }, { kind: "code", text: "d" }, { kind: "text", text: " " }, { kind: "math", text: "e" },
    ]);
  });
  it("keeps only http and https link targets, and shows the label for anything else", () => {
    expect(parseInline("[ok](https://example.com/a)")).toEqual([{ kind: "link", text: "ok", href: "https://example.com/a" }]);
    expect(parseInline("[bad](javascript:alert(1))").some((span) => span.kind === "link")).toBe(false);
    expect(parseInline("[bad](javascript:alert(1))")[0]).toEqual({ kind: "text", text: "bad)" });
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("sylf-native://x")).toBeNull();
  });
  it("leaves HTML as text", () => expect(parseInline("<img src=x onerror=alert(1)>")).toEqual([{ kind: "text", text: "<img src=x onerror=alert(1)>" }]));
});

describe("parseRichText", () => {
  it("reads headings, lists, quotes and joined paragraphs", () => {
    const blocks = parseRichText("# Title\n\nOne\ntwo\n\n- a\n- b\n\n1. x\n2. y\n\n> note");
    expect(blocks.map((block) => block.kind)).toEqual(["heading", "paragraph", "list", "list", "quote"]);
    expect(blocks[1]).toEqual({ kind: "paragraph", spans: [{ kind: "text", text: "One two" }] });
    expect(blocks[3]).toMatchObject({ kind: "list", ordered: true });
  });
  it("reads fenced code verbatim, including Markdown inside it", () => {
    expect(parseRichText("```ts\nconst a = **b**;\n```")).toEqual([{ kind: "code", text: "const a = **b**;", language: "ts" }]);
  });
  it("reads a table and display maths", () => {
    const blocks = parseRichText("| a | b |\n| --- | --- |\n| 1 | 2 |\n\n$$\nx^2\n$$");
    expect(blocks[0]).toMatchObject({ kind: "table" });
    expect((blocks[0] as { rows: unknown[] }).rows).toHaveLength(1);
    expect(blocks[1]).toEqual({ kind: "math", text: "x^2" });
    expect(hasMath(blocks)).toBe(true);
    expect(hasMath(parseRichText("plain"))).toBe(false);
  });
});

describe("checklists and callouts", () => {
  it("reads a checklist, with unboxed items in the same list unticked", () => {
    expect(parseRichText("- [ ] Read 4.2\n- [x] Past paper **Q3**\n- tidy notes\n\nafter")).toEqual([
      { kind: "checklist", items: [
        { checked: false, spans: [{ kind: "text", text: "Read 4.2" }] },
        { checked: true, spans: [{ kind: "text", text: "Past paper " }, { kind: "bold", text: "Q3" }] },
        { checked: false, spans: [{ kind: "text", text: "tidy notes" }] },
      ] },
      { kind: "paragraph", spans: [{ kind: "text", text: "after" }] },
    ]);
  });
  it("reads _underscores_ as italic, but never an underscore inside a word or a formula", () => {
    // Stage 6 live run: her note "_Stopped before I finished._" was drawn with its underscores.
    expect(parseInline("_Stopped before I finished._")).toEqual([{ kind: "italic", text: "Stopped before I finished." }]);
    expect(parseInline("I _did_ read it.")).toEqual([{ kind: "text", text: "I " }, { kind: "italic", text: "did" }, { kind: "text", text: " read it." }]);
    expect(parseInline("snake_case and my_file_name stay")).toEqual([{ kind: "text", text: "snake_case and my_file_name stay" }]);
    expect(parseInline("$x_1 + x_2$ and _ alone _")).toEqual([{ kind: "math", text: "x_1 + x_2" }, { kind: "text", text: " and _ alone _" }]);
    expect(parseInline("`a_b_c`")).toEqual([{ kind: "code", text: "a_b_c" }]);
    expect(parseInline("*star* still works")).toEqual([{ kind: "italic", text: "star" }, { kind: "text", text: " still works" }]);
  });

  it("leaves out a paragraph that is only escape characters a model wrote for line breaks", () => {
    // Stage 6 live run: a stored reply began "\\n\\n" (a backslash and an n, twice) before her words.
    expect(parseRichText("\\n\\n\n\nThe paper is out of 40 marks.")).toEqual([{ kind: "paragraph", spans: [{ kind: "text", text: "The paper is out of 40 marks." }] }]);
    expect(parseRichText("\\n")).toEqual([]);
    // Words that contain the characters stay as written, and so does a code block.
    expect(parseRichText("Use \\n for a new line.")).toEqual([{ kind: "paragraph", spans: [{ kind: "text", text: "Use \\n for a new line." }] }]);
    expect(parseRichText("```py\nprint('\\n')\n```")[0]).toMatchObject({ kind: "code" });
  });

  it("reads a web address written out bare as a link, without the sentence's punctuation after it", () => {
    // Stage 5 and 6 live runs: "question paper + mark scheme per session: https://mathsaurus.com/edexcel-a-level-further-maths-past-papers"
    expect(parseInline("per session: https://mathsaurus.com/edexcel-a-level-further-maths-past-papers")).toEqual([
      { kind: "text", text: "per session: " },
      { kind: "link", text: "https://mathsaurus.com/edexcel-a-level-further-maths-past-papers", href: "https://mathsaurus.com/edexcel-a-level-further-maths-past-papers" },
    ]);
    expect(parseInline("See https://example.com/a. Then (https://example.com/b), or <https://example.com/c>!")).toEqual([
      { kind: "text", text: "See " }, { kind: "link", text: "https://example.com/a", href: "https://example.com/a" },
      { kind: "text", text: ". Then (" }, { kind: "link", text: "https://example.com/b", href: "https://example.com/b" },
      { kind: "text", text: "), or " }, { kind: "link", text: "https://example.com/c", href: "https://example.com/c" }, { kind: "text", text: "!" },
    ]);
    // Brackets that belong to the address stay in it; a query string and a fragment too.
    expect(parseInline("https://en.wikipedia.org/wiki/Moment_(physics)")).toEqual([{ kind: "link", text: "https://en.wikipedia.org/wiki/Moment_(physics)", href: "https://en.wikipedia.org/wiki/Moment_(physics)" }]);
    expect(parseInline("https://example.com/p?year=2024&paper=3#q1,")[0]).toEqual({ kind: "link", text: "https://example.com/p?year=2024&paper=3#q1", href: "https://example.com/p?year=2024&paper=3#q1" });
    // Inside bold it is still a link; a Markdown link, code and anything that is not http(s) are read as before.
    expect(parseInline("**Papers: https://example.com/x**")).toEqual([{ kind: "bold", text: "Papers: " }, { kind: "link", text: "https://example.com/x", href: "https://example.com/x" }]);
    expect(parseInline("[site](https://example.com/a)")).toEqual([{ kind: "link", text: "site", href: "https://example.com/a" }]);
    expect(parseInline("`https://example.com/a`")).toEqual([{ kind: "code", text: "https://example.com/a" }]);
    expect(parseInline("javascript:alert(1) and ftp://example.com and www.example.com").some((span) => span.kind === "link")).toBe(false);
    expect(parseInline("https://")).toEqual([{ kind: "text", text: "https://" }]);
  });

  it("keeps a plain list plain, including a link that starts with a bracket", () => {
    expect(parseRichText("- a\n- [x](https://example.com)")[0]).toMatchObject({ kind: "list" });
  });
  it("reads tip, warning and note callouts with their own blocks, and maps other alert names", () => {
    const blocks = parseRichText("> [!tip] Remember\n> Resolve forces **first**.\n> - along the slope\n> - across it\n\n> [!WARNING]\n> Units!\n\n> [!important] Big\n> x\n\n> [!foo]\n> y");
    expect(blocks.map((block) => block.kind === "callout" ? block.tone : block.kind)).toEqual(["tip", "warning", "warning", "note"]);
    expect(blocks[0]).toMatchObject({ kind: "callout", title: [{ kind: "text", text: "Remember" }] });
    expect((blocks[0] as { blocks: { kind: string }[] }).blocks.map((block) => block.kind)).toEqual(["paragraph", "list"]);
    expect(blocks[1]).toMatchObject({ title: [] });
  });
  it("reads a plain quote as before and stops nesting callouts at a fixed depth", () => {
    expect(parseRichText("> just a quote")).toEqual([{ kind: "quote", spans: [{ kind: "text", text: "just a quote" }] }]);
    const deep = parseRichText(">".repeat(1) + " [!note]\n> > [!note]\n> > > [!note]\n> > > deepest");
    const inner = (deep[0] as { blocks: { kind: string; blocks?: { kind: string }[] }[] }).blocks[0]!;
    expect(inner.kind).toBe("callout");
    expect(inner.blocks!.map((block) => block.kind)).toEqual(["quote", "quote"]);
  });
  it("finds maths inside checklists and callouts", () => {
    expect(hasMath(parseRichText("- [ ] solve $x^2$"))).toBe(true);
    expect(hasMath(parseRichText("> [!tip]\n> $$\n> a\n> $$"))).toBe(true);
  });
});

describe("fenced payloads", () => {
  const chart = '```chart\n{"type":"bar","labels":["Mon"],"series":[{"name":"h","values":[2]}]}\n```';
  it("turns a valid payload into its block", () => {
    expect(parseRichText(chart)[0]).toMatchObject({ kind: "payload", payload: { kind: "chart", chart: { type: "bar", labels: ["Mon"] } } });
    expect(parseRichText("```svg\n<svg viewBox=\"0 0 4 4\"><rect width=\"4\" height=\"4\"/></svg>\n```")[0]).toMatchObject({ kind: "payload", payload: { kind: "svg" } });
    expect(parseRichText('```flashcards\n[{"front":"a","back":"b"}]\n```')[0]).toMatchObject({ kind: "payload", payload: { kind: "flashcards" } });
    expect(parseRichText('```QUIZ\n[{"question":"q","answer":"a"}]\n```')[0]).toMatchObject({ kind: "payload", payload: { kind: "quiz" } });
  });
  it("shows an invalid or hostile payload as its source", () => {
    expect(parseRichText("```chart\n{\"type\":\"pie\"}\n```")).toEqual([{ kind: "code", text: "{\"type\":\"pie\"}", language: "chart" }]);
    expect(parseRichText("```svg\n<script>alert(1)</script>\n```")).toEqual([{ kind: "code", text: "<script>alert(1)</script>", language: "svg" }]);
    expect(parseRichText("```quiz\nnot json\n```")[0]).toMatchObject({ kind: "code" });
  });
  it("waits on an unclosed payload while live, and reads it as it stands when finished", () => {
    const partial = '```flashcards\n[{"front":"a","back":';
    expect(parseRichText(partial, { live: true })).toEqual([{ kind: "pending", payload: "flashcards" }]);
    expect(parseRichText(partial)).toEqual([{ kind: "code", text: '[{"front":"a","back":', language: "flashcards" }]);
    expect(parseRichText(chart.slice(0, -3), { live: true })).toEqual([{ kind: "pending", payload: "chart" }]);
    expect(parseRichText(chart.slice(0, -3))[0]).toMatchObject({ kind: "payload" });
    expect(parseRichText("```ts\nconst a", { live: true })).toEqual([{ kind: "code", text: "const a", language: "ts" }]);
  });
});

describe("maths delimiters", () => {
  const math = (source: string) => parseInline(source).filter((span) => span.kind === "math").map((span) => span.text);
  it("reads $…$, \\(…\\) and $$…$$ inside a line", () => {
    expect(math("so $W\\sin\\theta$ and \\(a = g\\sin\\theta\\) and $$F = ma$$ too")).toEqual(["W\\sin\\theta", "a = g\\sin\\theta", "F = ma"]);
    expect(math("$x$ and $\\mu_s=0.5$")).toEqual(["x", "\\mu_s=0.5"]);
  });
  it("leaves money as money, and reads \\$ as a dollar", () => {
    expect(math("It costs $5 and $10 today.")).toEqual([]);
    expect(parseInline("It costs $5 and $10 today.")).toEqual([{ kind: "text", text: "It costs $5 and $10 today." }]);
    expect(parseInline("Pay \\$20, then solve $x$.")).toEqual([{ kind: "text", text: "Pay $20, then solve " }, { kind: "math", text: "x" }, { kind: "text", text: "." }]);
  });
  it("reads display maths in every form models write it", () => {
    const blocks = (source: string) => parseRichText(source).filter((block) => block.kind === "math").map((block) => (block as { text: string }).text);
    expect(blocks("$$\nx^2\n$$")).toEqual(["x^2"]);
    expect(blocks("$$x^2 + 1$$")).toEqual(["x^2 + 1"]);
    expect(blocks("$$x^2\n+ 1$$")).toEqual(["x^2\n+ 1"]);
    expect(blocks("\\[\n\\frac{a}{b}\n\\]")).toEqual(["\\frac{a}{b}"]);
    expect(blocks("\\[ E = mc^2 \\]")).toEqual(["E = mc^2"]);
    expect(blocks("Before\n\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}\nAfter")).toEqual(["\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}"]);
    expect(parseRichText("Before\n\\begin{aligned}\na &= b\n\\end{aligned}\nAfter").map((block) => block.kind)).toEqual(["paragraph", "math", "paragraph"]);
  });
  it("does not read maths inside code", () => {
    expect(parseRichText("```\n$$x$$\n\\[y\\]\n```")).toEqual([{ kind: "code", text: "$$x$$\n\\[y\\]", language: "" }]);
    expect(math("`$x$`")).toEqual([]);
  });
});

describe("maths inside bold and italic", () => {
  it("keeps the formula and the emphasis", () => {
    expect(parseInline("**5. Quick check at $x=0$.** Done")).toEqual([
      { kind: "bold", text: "5. Quick check at " }, { kind: "math", text: "x=0" }, { kind: "bold", text: "." }, { kind: "text", text: " Done" },
    ]);
    expect(parseInline("*so $a$ grows*")).toEqual([{ kind: "italic", text: "so " }, { kind: "math", text: "a" }, { kind: "italic", text: " grows" }]);
    expect(parseInline("**plain**")).toEqual([{ kind: "bold", text: "plain" }]);
  });
});

describe("dividers (Stage 6 live run)", () => {
  it("reads three or more dashes, stars or underscores alone on a line as a divider, not words", () => {
    expect(parseRichText("Front: one\n\n---\n\nFront: two\n***\n_ _ _").map((block) => block.kind)).toEqual(["paragraph", "rule", "paragraph", "rule", "rule"]);
    expect(parseRichText("a -- b\n\n--").map((block) => block.kind)).toEqual(["paragraph", "paragraph"]);
    expect(parseRichText("| a | b |\n| --- | --- |\n| 1 | 2 |")[0]!.kind).toBe("table");
  });
});

