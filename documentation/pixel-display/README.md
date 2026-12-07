# Pixel Companion / Pixel Display

**Current status:** the Pixel system is the sole in-app companion presentation.
Dashboard, Studio Hub, Customizer, Pixel Studio, profiles, friends, Focus Parties,
Shop, Items and Collection use the shared Pixel presenter. Users supply all character artwork; built-in Pixel characters and raster
previews are retired. Empty displays invite creation or show a neutral placeholder.
The separate landing SVG illustration remains.

Start with the [current contract](pixel-display-contract.md) and
[authoring guide](authoring-guide.md). The consolidation implementation report
records fixes, database protections, browser evidence and verification limits.
The approved audit is the design input;
its findings describe the pre-consolidation application.

## Current owners

| Concern | Owner |
| --- | --- |
| Logical geometry, framebuffer, scheduling | [engine](../../lib/pixel-display/engine/) |
| Canvas presentation and DPR | [renderers](../../lib/pixel-display/renderers/) |
| React lifecycle/visibility | [React host](../../lib/pixel-display/react/) |
| Native creation conversion and sampling | [asset](../../lib/pixel-display/content/asset/) |
| Immutable content identity/animation/effects | [Sylf content](../../lib/pixel-display/content/sylf/character.ts) |
| Explicit reusable presentation | [PixelCompanion](../../app/components/companion/PixelCompanion.tsx) |
| Own progression reactions | [dashboard adapter](../../app/dashboard/pixel-companion-adapter.ts) |
| Compatibility/canonical catalog | [resolver](../../app/dashboard/pixel-modular-character.ts), [registry](../../app/dashboard/pixel-cosmetic-registry.ts) |
| Owner library subscriptions | [pixel-creations-client](../../lib/pixel-creations-client.ts) |
| Artwork transactions/revisions | [pixel-creation-service](../../lib/pixel-creation-service.ts), [API](../../app/api/pixel-creations/route.ts) |
| Authorized target-user descriptors | [pixel-companion-service](../../lib/pixel-companion-service.ts) |
| Customizer and Hub | [identity](../../app/locker/components/identity/) |
| Drawing/history/timeline/recovery | [Studio](../../app/locker/components/studio/) |
| Database integration | [disposable harness](../../scripts/test/test-pixel-postgres.mjs) |
| Regressions/boundaries | [Pixel tests](../../__tests__/pixel-display/), [dashboard tests](../../__tests__/dashboard/), `npm run typecheck:engine` |

Use explicit target-user descriptors on foreign-user surfaces. Never substitute
an Auth-backed own-library adapter for another person's companion.

The dashboard presentation report
records the compact overview, segmented meters, responsive framing, and theme QA.
The Pixel Studio workspace report records
the bounded canvas, persistent drawing controls, mobile settings drawer and QA.

The user artwork report records retirement
of both built-in characters, empty-display onboarding, selection behavior and QA.

## Historical evidence

Engineering audit,
Phase 0, Phase 1,
Phase 2, Phase 3,
Phase 4, Phase 5,
Phase 6, Phase 7,
Phase 8. Reports describe their own run; current source,
tests and the current contract resolve discrepancies.

The older [layered PNG contract](../pixel-companion/README.md) is historical.
The pre-implementation product vision is
retained as design history; the current contract supersedes it.
The [landing companion contract](../landing-companion/README.md) remains a separate
active system. Keep reports/evidence under `reports/<task-or-phase>/`; preserve
historical writer paths rather than revising old measurements.
