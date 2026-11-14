# Prompt for the next coding session

Copy everything inside the box into a new session. Fill in the two places marked ✏️ first.

````text
You are continuing work on Sylf (repository at /Users/aliumair/Desktop/sylf). Read AGENTS.md first and follow it.

TASK: Implement "Sylvie on the Workspace canvas" for Sylf Native, Stage ✏️1 only (or the stage I name here), from the approved plan.

READ BEFORE ANY CODE
1. documentation/native/workspace/sylvie-canvas/plan-detailed.md: the technical plan. It names every existing owner to extend, the card format, server changes, security rules, stages, files and verification commands.
2. documentation/native/workspace/sylvie-canvas/plan-simple.md: the owner-facing version. Its section 14 holds the owner's open questions.
3. The owner's answers and feedback on the plan (copy them into section 12 of plan-detailed.md before you start, and treat them as overriding the plan where they differ):
   ✏️ <paste your answers to questions 1–6 and any other feedback here>
4. Verify the plan's "What exists today" facts against the source before relying on them. Source wins over the plan.

BRANCH
- The plan lives on branch native/sylvie-canvas-plan. Create a new branch from it named native/sylvie-canvas-stage-<n>. Commit your work on that branch before the session ends. Do not push and do not merge into main unless I ask.

RULES
- Build only the stage I named. When it is done, stop and ask for my approval before starting the next stage.
- Reuse the owners the plan names: useSylvieTurn, sendToSylvie, the chat route and its stream sink, lib/ai routing/quotas/entitlements, the planner research stack, the Workspace model, canvas maths and Spaces store, RichText's safe parser, and the Notes library. Do not build parallel systems.
- No Prisma migration. Every server change is opt-in (surface=canvas). The web app's behaviour must not change except for the display fallback in Stage 2.
- Every mutation stays a signed proposal the student confirms. UI-only tools must never enter MUTATION_TOOLS. Web pages and workspace excerpts are untrusted reference data. Sanitize SVG with an allowlist and never render raw model SVG.
- Ask me before: any live DeepSeek call (it costs money), any Android tablet run, installing new dependencies, or anything outside the stage. Never type my password; I sign in myself. Never dismiss security dialogs on the tablet.
- Use Sylf's semantic theme tokens. Check light and dark modes and a custom accent colour.
- On this 8 GB Mac, run the root typecheck with NODE_OPTIONS=--max-old-space-size=4096 and not alongside Vitest.

DONE FOR A STAGE MEANS
- The stage's "Done when" list in plan-detailed.md section 5 is met, with the tests it names added and passing.
- Relevant checks run and reported honestly (pass, fail or skipped and why): native `npm run verify`; root tests, typecheck and ESLint on changed files for server changes; the desktop workspace-check group when the canvas changed.
- Visually checked in the desktop app signed in. Start the server with `npm run dev` (or the "sylf-server" entry in .claude/launch.json), then from native/ run `SYLF_BACKEND_ORIGIN=http://localhost:3000 npm run desktop:start`.
- A short stage report at documentation/native/workspace/sylvie-canvas/reports/stage-<n>/README.md with evidence beside it. Current docs updated as the plan's section 8 says. A commit on the stage branch.
- End with a plain-language summary for me (no jargon): what I can try now, what wasn't verified, and the question of whether to start the next stage.
````
