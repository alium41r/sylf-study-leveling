# Performance audits and experiments

These are dated reports and measurement sets, not current architecture or performance guarantees. Existing report/evidence directories and test output locations are preserved.

| Area | Report and evidence | Role |
| --- | --- | --- |
| November performance modernization (Phase 2 completion & live verification) | November 2 Phase 2 report, [summary](FINAL-MODERNIZATION-REPORT.md), live & static evidence | Compact authenticated media references (-98% to -99.1% payload size on stats/friends/conversations), `/focus` & `/goals` lazy Markdown splitting (-25.5% to -28.6% JS), URL-aware SWR cache invalidation, request-scoped auth deduplication, and live production server + Headless Chrome CDP verification. |
| November performance modernization (Phase 1) | November 1 modernization report, [summary](FINAL-MODERNIZATION-REPORT.md), before/after evidence | End-to-end implementation and verification of bundle splitting, 60fps acoustics isolation, reactive SWR client caching, social/chat/realtime deduplication, scroll-lock safety, and N+1 block query batching. |
| Hosted AI telemetry migration | October 15 migration verification | Exact pending migration applied through the existing Prisma/Supabase workflow; real database logging/cost/chat checks rolled back all fixtures. Records unrelated schema drift without applying it. |
| Current AI accounting | [Dispatch contract](ai-accounting.md), October 15 implementation, verification evidence | Active-path telemetry, budgets, cancellation and reuse. Separates offline measurements, baseline failures, deployment prerequisites and excluded legacy flows. |
| AI usage, cost and latency | October 15 AI audit, aggregate evidence and reproduction | Read-only source/database audit; separates verified counters, list-price scenarios, missing telemetry and unfinished Planner V2. No new provider calls or runtime changes. |
| September performance baseline | [Phase 0 modernization report](phase-0/MASTER-MODERNIZATION-REPORT.md), artifacts | Audit/architecture deliverable anchored to September 11/14 builds; it records concurrent source drift and unimplemented roadmap recommendations. |
| Earlier companion prototype | [Prototype report](companion-prototype/README.md), [measurements](companion-prototype/measurements.json) | Historical Pixi mesh Phase 1 experiment. |
| Earlier prototype refinement | [Phase 2 review](companion-phase2/README.md), [measurements](companion-phase2/measurements.json), [contact comparison](companion-phase2/contact-comparison.json) | Historical follow-up to that prototype; its video/production descriptions are task-era facts. |
| Planner/research measurements | Shared artifacts, [Planner evidence index](../planner/README.md#evidence-and-functional-locations) | Corpus, thinking-cost, and fetch-concurrency outputs are intentionally retained at existing executable writers' paths. |

The Pixi prototype phases are separate from [pixel companion Phase 1/2](../pixel-companion/README.md) and the [SVG capability test](../svg-companion/README.md). Reports and all evidence remain recoverable; identical or similarly named measurements can represent different run contexts and have not been deduplicated.
