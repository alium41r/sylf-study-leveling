# Sylf Native speed plan

**Status: proposed, written 20 November 2026. Nothing here is built or measured yet.** This is a pathway, not a governing contract. It will change as the measuring phases teach us what is actually slow. Every phase can be reordered, split, merged or dropped, and the "What could change this plan" section says when. Source, tests and measurements win over this page.

## Why this exists

On 20 November 2026 the owner used the production Native app on the tablet and found the delay too long to accept. Native is its own codebase (`native/`: the Expo app and the Electron host), separate from the web app's UI, but it reaches every piece of data through the existing Next.js API on Vercel and then PostgreSQL. The aim is an app that feels like a good Android or Mac app: screens appear at once, taps respond at once, and the network is never something the person watches.

The owner is willing to change anything: nobody else uses the app yet, so the architecture can move now.

## What we know, and what we only believe

Observed in the code on 20 November 2026:

- Native screens read through `useResource` and the `@sylf/backend` client (`native/packages/backend/src/resources.ts`). That store dedupes reads, keeps the last good value on screen during a refresh, and invalidates by tag.
- **That store is memory only.** Its own header says nothing is ever written to disk. So every cold launch starts with no data, and every first screen waits on the network. This is the most likely largest cause of the felt delay, and the main thing a local database fixes.
- Time spent studying already has a local journal (`journal-storage.ts`, the session bridge). Notes have local storage on the device. Nothing else persists.

Believed, not proven. Phase 1 exists to test each of these:

1. One network round trip per screen, plus the TLS and connection set-up after a cold start.
2. Vercel serverless cold starts on the first request after quiet.
3. A distance between the Vercel function region and the database, so every query pays it, and one API call often runs several.
4. Request waterfalls, where one read waits on another.
5. Large or over-fetched responses.
6. Slow queries: missing indexes, N+1 patterns, heavy work in a route.
7. App start-up cost on the device itself (JS bundle, Hermes start, first render), which is not the network at all.

## Principles

- **Measure before fixing.** A phase that changes behaviour must name the number it moves, from a recorded baseline.
- **The server stays the source of truth** for accounts, rewards, settlement, ledgers and replay guarantees. Local data is a copy and a queue, not a second authority.
- **Local-first only where the user owns the data** (tasks, notes, subjects, schedule, settings). Server-authoritative where the server must decide (XP and reward claims, Focus Parties and Realtime, AI and the planner).
- **Extend the owners that exist** (`@sylf/backend` resources and journal, `lib/client-data-cache.ts` on the web side) instead of building a parallel data system.
- **Loading animations hide real work. They never add waiting.** See Phase 3.
- **Presume broken until a real test shows otherwise.** Anything that touches the tablet is tested on the tablet.
- One screen at a time, Home first, each tested before the next.

## Phases

Phases 0 to 2 are mostly read-only or low-risk and tell us what the rest should be. Phases 3 to 6 are provisional until Phase 1 reports.

### Phase 0: baseline and instrumentation

Goal: be able to say a number, on the real tablet, for every claim.

- Define the journeys that matter: cold launch to Home usable, warm launch, switching Spaces, opening Workspace, opening Notes, opening a plan, starting and finishing a study session, a mutation (tick a quest) to visible result.
- Add lightweight timing to the backend client (request start, first byte, finished, payload size, status, which key and which route) and to screens (time to first meaningful paint, time to usable). Keep it off in production unless switched on, and keep it free of personal data.
- Record a baseline table: each journey, cold and warm, on the tablet on Wi-Fi, on the tablet on a poor connection, and on the Mac. Keep the runs and the date beside the table.
- Decide the budgets with the owner. Proposed starting points: warm screen change under 100 ms to content, cold launch to usable Home under 1.5 s, a tap acknowledged under 100 ms, nothing blocking on the network for data already seen once.

Done when: a repeatable measurement script or procedure exists and the baseline is written down.

### Phase 1: find the causes

Goal: turn the believed list above into a ranked list of proven causes.

- **Network and server:** time each route Native calls at launch and per screen, cold and warm, from the tablet and from a machine near the server, so network distance and server time separate. Check the Vercel function region against the database region. Check connection pooling and cold-start frequency (Vercel runtime logs and observability).
- **Queries and logic:** for the slowest routes, list every query they run, their time, and their row counts. Look for N+1 reads, missing indexes, work done inline that could be precomputed or cached, repeated session and ownership lookups, and routes that do more than the screen needs.
- **Waterfalls and payloads:** map what each screen requests and in what order, what it waits on, and how large each response is against what the screen shows.
- **Device:** time the app start with the network removed (airplane mode with the old data): bundle load, Hermes start, first render, and any heavy work on the JS thread. This separates "the network is slow" from "the app is slow".
- **Findings report:** a ranked table of causes with evidence, the effect on each journey, and a proposed fix with its size. Stored in `reports/` beside this page. The report decides what Phases 2 to 6 contain.

Done when: every item in the believed list is confirmed, refuted or marked unknown with a reason.

### Phase 2: server and query fixes (cheap, high return)

Provisional. Only what Phase 1 proved.

- Put the function region next to the database; use pooled connections.
- Fix slow queries and indexes (each with a migration and a regression test).
- Merge chatty screens into one purpose-built read, and remove waterfalls.
- Trim payloads to what the screen shows; add HTTP caching or short server-side caching where the data allows.
- Reduce cold starts where the platform allows it.

Done when: the Phase 0 numbers for the affected routes have improved by a stated amount, and the tests for the changed routes pass.

### Phase 3: perceived speed, loading states and motion

Goal: when waiting is unavoidable, it looks intentional and calm, and nothing flashes.

- One shared loading vocabulary in the design system: skeletons shaped like the real content, a subtle progress hint for longer waits, and a short entrance animation when content arrives. Reuse the Aloft motion tokens and respect reduced-motion.
- **Timing rules, not decoration:** show nothing for the first ~150 ms (most reads finish before then); if a loading state does appear, keep it up for a minimum of about 300 ms so it never flickers; never hold content back once it is ready, apart from that minimum. The rules are proposals to be tuned on the tablet.
- A startup screen for the one place with real unavoidable work (first sign-in on a device, or the first sync): honest about what it is doing, with a visible way forward if it is slow or offline.
- Every screen already has the states loading, offline, failed and empty (the backend guide, section 3); this phase makes them feel consistent and polished.

This phase hides work that the other phases cannot remove, and it does not replace them. Once Phase 4 lands, most skeletons should rarely be seen.

Done when: the shared components exist, the main screens use them, and a tablet check confirms nothing flickers and nothing waits longer than the work.

### Phase 4: local database and persisted read cache

Goal: after the first visit, a screen renders from the device instantly and refreshes behind it.

- Choose and persist: SQLite through Expo on the tablet and phone, and the equivalent on the Electron host behind the existing platform adapter (`native/packages/platform`). The adapter keeps screens platform-free.
- Extend `resources.ts` into stale-while-revalidate backed by disk: on launch a read returns the stored copy marked stale, then refreshes. Keep the current guarantees (dedupe, tags, cancellation, foreground and reconnection refresh).
- Per-account storage: keyed to the signed-in owner and wiped at sign-out, as the current store is cleared. Decide encryption at rest and what the tablet's lock screen means for it.
- Schema versioning and migration of the local store, and a safe "reset local data" path, because the local copy can always be rebuilt from the server.
- Start with the reads on Home, then the others, by measured benefit.

Done when: cold launch shows last-known Home content without waiting for the network, on the tablet, and the numbers in Phase 0 show it.

### Phase 5: writes, queue and sync for user-owned data

Goal: edits feel instant and survive being offline.

- Optimistic write to the local store, then a durable queue that sends to the server, with the existing journal as the model (idempotent, replay-safe).
- Per data type: the conflict rule, what the server returns, and what the screen shows when the server disagrees. Start with the simplest (tasks, quest ticks, subjects, schedule edits, settings), then notes.
- **Explicitly not local-first:** reward and XP claims, settlement, Focus Parties and Realtime, AI and planner generation. The device records that something happened and shows a provisional value; the server computes and confirms. Preserve the atomic RPCs, ledgers and replay behaviour.
- Server support for efficient sync where Phase 1 shows it is needed: change cursors or "since" reads so the device fetches only what changed, instead of whole lists.

Done when: a documented list says which data is local-first, which is not, and why; a test per rule proves the rule, including the offline and conflict cases.

### Phase 6: start-up, prefetch and device performance

Provisional. Driven by the device measurements in Phase 1.

- Start-up: bundle size and split, work moved off the first frame, lazy loading of heavy Spaces and tools, a leaner first render.
- Prefetch the next likely screen's data while the person is on the current one, and keep it small.
- Review animation and list performance on the tablet where Phase 1 found dropped frames.

### Phase 7: verify and keep it fast

- Re-run the full Phase 0 journey table on the tablet and the Mac after each phase, and again at the end. Compare against the baseline and the budgets.
- Keep a performance check in the regular verification routine, with the budgets written down, so a later change cannot quietly undo this.
- Update the backend guide and the feature indexes to describe the final architecture, and write the report beside this page.

## What could change this plan

- If Phase 1 shows the lag is mostly region and slow queries, Phase 2 may remove most of the problem and Phases 4 and 5 shrink or defer.
- If Phase 1 shows the lag is mostly the device (start-up, rendering), Phase 6 moves forward and Phase 4 has less to gain.
- If the local database proves heavier than its benefit on the Electron host or the tablet, fall back to a smaller persisted cache of key reads.
- If a data type turns out to need the server to decide, it moves out of Phase 5 and stays online-first.
- If we find a cause not on the believed list, it gets its own phase.

## Open questions for the owner

1. The speed budgets in Phase 0: are the proposed numbers right, or should any be stricter?
2. Offline use: how much should work with no connection at all (read-only, or edits too)? This sets how far Phase 5 goes.
3. Is the Electron desktop host held to the same standard as the tablet, or is the tablet the priority?
4. Is local data encrypted at rest on the device a requirement?

## Related

- [Backend guide](../backend/README.md): the client, resources, tags and states this plan extends.
- [ADR 0011: the shared backend foundation](../decisions/0011-shared-backend-foundation.md): the decisions on cached reads and connectivity.
- [Tablet checklist](../handoffs/tablet-checklist.md): where tablet verification is recorded.
