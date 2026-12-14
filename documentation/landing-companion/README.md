# Landing companion history and evidence

**8 October 2026:** built-in Pixel characters, raster previews and their comparison
route are retired. Users supply their own artwork. The landing SVG illustration
is separate. See the [current Pixel contract](../pixel-display/pixel-display-contract.md).


Current source entry points are the [SVG renderer](../../app/components/landing/companion/Companion.tsx), [artwork](../../app/components/landing/companion/artwork.tsx), [MagicalEyes](../../app/components/landing/companion/MagicalEyes.tsx), [review surface](../../app/components/landing/companion/CompanionReview.tsx), [JourneyCompanion](../../app/components/landing/companion/JourneyCompanion.tsx), and [JourneyPath](../../app/components/landing/journey/JourneyPath.tsx). Reports below describe their own task state and are not current contracts.

The authenticated app also reuses this renderer as its floating quick-chat companion. Its sidebar visibility control, interaction and glass chat presentation are documented in [Floating companion and quick chat](floating-companion.md), with implementation verification.

The celestial world is owned by [CelestialDecor](../../app/components/landing/journey/CelestialDecor.tsx), its [CSS module](../../app/components/landing/journey/CelestialDecor.module.css), and [CelestialMotifs](../../app/components/landing/journey/CelestialMotifs.tsx). Decoration materials inherit the landing's `data-surface` palette through `--decor-*` aliases. Light-mode aliases change the glass, paper, leaves and decorative ink; SVG properties retain the original dark materials as fallbacks. The landing's [existing theme owner](../../app/components/landing/journey/JourneyLanding.tsx) and local page aliases remain separate from app background preferences.

Landing account navigation is development-only: [JourneyLanding](../../app/components/landing/journey/JourneyLanding.tsx) omits its Dashboard/Log in link in production and passes the same visibility decision to [LandingFooter](../../app/components/landing/LandingFooter.tsx). Early-access CTAs and [WaitlistSignup](../../app/components/landing/journey/WaitlistSignup.tsx) remain public. Separately, the existing [prelaunch flag](../../lib/prelaunch.ts) makes [proxy](../../proxy.ts) redirect all other page routes to `/`, even for signed-in visitors; APIs and static assets retain their existing behavior. Enable `PRELAUNCH_MODE=true` in the production environment before a landing-only release, and leave it unset/false locally. See the [launch checklist](../runbooks/LAUNCH-CHECKLIST.md#7-set-prelaunch_modetrue) for deployment configuration.

| Historical work | Report | Evidence preserved at its existing location |
| --- | --- | --- |
| Painted rig and handoff | Redesign, implementation handoff | QA, art provenance, bundle sizes, retired file record, and design/reference images in this directory. The redesign report's pending checks are preserved as written. |
| Motion/life pass | Motion report | Motion captures; the existing `pixel-probe.mjs` harness and its output stay at their functional paths. Browser-profile caches are not documentation. |
| State polish | Implementation report | State-polish sheets and visual checks; final captures supersede iterations for that task, while iterations are retained. |
| Magical eye system | Implementation report | Magical eye results and captures. |
| Celestial world, 1 October | World-pass report | World browser/accessibility evidence. |
| Overlap/scroll performance follow-up, 1 October | Performance fix | Offline layer renderings/measurements. The world-pass browser measurements predate this follow-up. |
| Celestial light materials, 3 October | Light-mode decorations | Offline SVG material comparisons. Live desktop/mobile browser composition was not verified in this run. |

The archived state-polish handoff proposes geometry before the implementation report's completed polish. It is preserved for rationale, not current instructions.

Separate histories remain separate: [pixel Phase 1/2 and current asset contract](../pixel-companion/README.md), [SVG capability test](../svg-companion/README.md), and [older Pixi prototype performance experiments](../performance/README.md). No root companion report was byte-identical to an existing structured Markdown report; each retained unique content.

The existing evidence paths are used by verification scripts. Keep them intact, and place new reports under `documentation/landing-companion/reports/<task-or-phase>/` with their evidence. Source paintings, eye sheets, fonts, runtime images, and product code are outside this documentation organization.
