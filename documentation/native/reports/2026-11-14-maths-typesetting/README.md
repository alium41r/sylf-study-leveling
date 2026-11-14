# Maths typesetting in Sylf Native

**Date:** 14 November 2026
**Branch:** `native/sylvie-canvas-stage-2` (its first commit; separate from the canvas stage itself). Not pushed, not merged.
**Asked by the owner:** "fix the latex rendering issue for the native app. i can see latex symbols instead of it being properly formatted." The owner approved adding KaTeX to Native.

## What was wrong

Native had no typesetter. Its renderer read LaTeX into plain Unicode (`shell/rich-text/math.ts`) and showed anything it did not know as written, so students saw raw LaTeX:

- Delimiters it did not recognise: `\(…\)`, `\[…\]`, `$$…$$` on one line, and bare `\begin{aligned}`-style environments came through as text.
- Letters with no small Unicode form it knew: `\mu_s` showed as `μ_s`, `F_\perp` as `F_(⊥)`, `30^\circ` as `30^∘`.
- Even where the reading worked, a fraction stayed on one line (`a⁄b`).

## What changed

| Piece | Where | What it does |
| --- | --- | --- |
| KaTeX 0.18.4 | `native/apps/sylf/package.json` | The same library and version the website uses. Loaded only once a reply has maths (`import("katex")`), so other screens do not pay for it. |
| Typesetting | `shell/rich-text/math-markup.ts`, `MathText.web.tsx` | In the web build and the desktop app, each formula is typeset by KaTeX as **MathML**, which Chromium draws natively with the system's maths font: no stylesheet or font files ship. The options are the website's (`trust: false`, `strict: "ignore"`, `maxExpand: 1000`, `maxSize: 20`), so links, HTML, classes, styles and images are refused. A second check refuses any markup that has a script, link, image or event handler, and anything over 4,000 characters is not typeset. What KaTeX refuses is read into Unicode instead, and the reading stays the accessible label. |
| Phone and tablet | `shell/rich-text/MathText.tsx` | Unchanged approach (Unicode reading), because a typesetter there needs a web view per formula. It is planned with the canvas polish (Sylvie on the canvas, Stage 6). |
| Delimiters | `shell/rich-text/parse.ts` | Inline `$…$` (now with Pandoc's rule, so "$5 and $10" stays money), `\(…\)` and `$$…$$` inside a line; display `$$` / `\[` blocks on their own lines, on one line, or opening on one line and closing on a later one; and bare `\begin{equation|align|aligned|gather|cases|matrix|…}` blocks. `\$` is a literal dollar. Nothing inside code is read as maths. |
| Better reading | `shell/rich-text/math.ts` | More small letters (`ₛ`, `ₚ`, `ˢ`, `ᵀ`…), `^\circ` as a degree sign, environments read row by row (`a = b; c = d`), `\mathbb{R}` as ℝ, `\boxed`, `\displaystyle`, sized brackets and more symbols. |

## Checks

| Check | Result |
| --- | --- |
| Unit tests (`npx vitest run apps/sylf/src/shell`) | **Pass**, 109 tests. New: `math-markup.test.ts` runs the real KaTeX: MathML out, `\href{javascript:…}`, `\url`, `\includegraphics` and the `\html…` commands produce no link, image, class, id, style or data attribute, oversized input and a macro bomb return null, sizes are clamped, and markup-looking text is escaped. New cases in `parse.test.ts` (every delimiter, money, `\$`, maths inside code) and `math.test.ts`. One older test now sees adjacent text as one piece (`"bad)"`); what is drawn is unchanged. |
| Typecheck, ESLint, boundaries, single copy | **Pass** (`tsc -p tsconfig.json`, `eslint shell/rich-text`, `check:boundaries`, `check:single-copy`). |
| Desktop `sylvie-blocks` group | **Pass**, 22 of 22: [evidence/electron-workspace-check.json](evidence/electron-workspace-check.json). The fixture's reply now has inline `$…$` and `\(…\)` maths and a `\[…\]` display block with a fraction; the check finds 6 typeset inline formulas, 1 display block, a stacked fraction and no raw LaTeX on screen. |

Screenshots of the top of the reply, where the maths is: [dark](evidence/sylvie-blocks-dark-answer.png), [light](evidence/sylvie-blocks-light-answer.png), [custom accent](evidence/sylvie-blocks-custom-answer.png).

**Not verified:** a new live DeepSeek reply (not needed: the parser and typesetter were tested with the LaTeX the real reply used), and the tablet (unchanged approach there).

## Known limits

- Chromium's MathML puts a little less space around `\sin` and `\cos` than the website's HTML output does (`mg sin θ` reads closer to `mgsinθ`).
- On the tablet, fractions still read on one line until its typesetter lands.
