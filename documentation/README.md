# Sylf documentation

Start with the current contracts and feature indexes below. Reports describe a particular task or measurement run; their completion claims and limitations are historical. Source, tests, schema, and configuration resolve disagreements about the current implementation.

## Current documentation and implementation entry points

| Area | Start here | Role |
| --- | --- | --- |
| Project setup | [Project README](../README.md), [package scripts](../package.json), [environment example](../.env.example), [agent instructions](../AGENTS.md) | Project setup and repository rules; read the installed Next.js guides before code changes. |
| Pixel companion | [Pixel asset contract](pixel-companion/pixel-asset-contract.md), [pixel index](pixel-companion/README.md) | **Current technical contract**; Phase 1/2 reports remain historical. |
| Pixel Display | [Pixel Display contract](pixel-display/pixel-display-contract.md), [Pixel Display index](pixel-display/README.md) | **Current technical contract** for the logical pixel-matrix engine: layer boundaries, bounds contract, runtime, and the candidate presentation values Phase 0 chose. |
| Timer lifecycle | [Timer contract and audit](timer/README.md) | Epoch accounting, immediate local ending, durable recovery, atomic settlement, party timers and deployment evidence. |
| Focus backgrounds | [Content specification](specifications/features/focus-backgrounds-content-spec.md) | Asset/content standards, retained with the documentation specifications. |
| Calendar | [Personal calendar contract](calendar/README.md) | Current calendar workspace, notes/recognition/search, collaboration, Sylvie, provider integrations, security and deployment limits. |
| Sylf Notes | [Notes index](notes/README.md), [durable foundation](notes/foundation.md), [paper/handwriting](notes/ink.md), [PDF](notes/pdf.md) | Shared rich-text, paper notebooks and PDF annotations, encrypted local persistence, recovery and Google Drive adapter; deployment, live-provider, hardware and academic-year scale gates remain. |
| Resources | [Resources contract](resources/README.md), [adding a subject](resources/ADDING-A-SUBJECT.md) | Cambridge A Level library and its PDF reader with ink (Phase 1: reader and ink storage). |
| Study Workspaces | [October master plan](workspaces/master-plan-october-2026.md) | Complete user-provided direction; Notes/Workspace/Session ownership boundaries. Workspace implementation is separately scoped. |
| Web navigation | [Spaces navigation](web/navigation/README.md) | **Current contract** for the website's Spaces switcher, rail, mobile drawer and Space motion, and which web page lives in Home, Workspace or Sylf World. |
| Sylf World | [World contract](world/README.md) | **Current contract** for the 3D world at `/world` on computers: islands, Build Mode, materials, saving, the map and the rules that keep it out of every other page. |
| Web objectives | [Objectives board](web/objectives/README.md) | **Current contract** for the merged goals and quests page at `/goals`: layout, linking, select mode and bulk delete. |
| Web Canvas | [Canvas contract](canvas/README.md) | **Current contract** for the web Canvas at `/canvas`, the web port of Native's Workspace: engine, shell parts, tool contract, persistence, performance, Sylvie on the canvas and known limits. |
| Web social | [Focus Party, Messages and Groups](web/social/README.md) | **Current contract** for the website's Focus Party hub, lobby, drop-in flow and focus room, and the Messages and Groups tabs on `/social`. |
| Sylf Native | [Native index](native/README.md), [tablet checklist](native/handoffs/tablet-checklist.md), [master plan](native/master-plan.md), [workspace README](../native/README.md) | **Primary client and source of truth.** [ADR 0001](native/decisions/0001-technology-stack.md): React Native + Expo on tablets, Electron desktop. Phase 14 and the 10–13 November quality pass and Home redesign are committed and verified on the Mac; tablet verification is outstanding. |
| Planner and research/search | [Planner index](planner/README.md) | Current source entry points, architecture contracts, and design inputs. |
| Sylvie assistant | [Sylvie runtime contract](sylvie/README.md) | Shared persona, selective Archive retrieval, page context, confirmed tools and existing Planner handoff. |
| Landing, SVG, and companion | [Landing index](landing-companion/README.md), [SVG index](svg-companion/README.md) | Current source entry points and companion capability documentation. |
| Onboarding | [Onboarding index](onboarding/README.md) | Current implementation entry points. |
| Authentication | [Authentication experience](authentication/README.md) | Login/signup owners, responsive SVG floating island and canonical companion, appearance, accessibility, and motion. |
| System Hub | [System Hub index](system-hub/README.md) | Collection, Achievements, and Archive implementation. |
| Progression celebrations | [Progression index](progression/README.md) | Level-up celebration contract and progression notes. |
| Visual design and timers | [Design index](design/README.md) | Existing page directions, with the generic master and outdated landing note explicitly qualified. |
| Super Simple mode (web) | [Super Simple mode](design/super-simple-mode.md) | **Current contract** for the web-only, per-device simplified layout toggled in System Hub → Appearance, with its developer hooks and per-surface behaviour. |
| Infrastructure | [Infrastructure index](infrastructure/README.md) | Repository consolidation and database migration notes. |
| Architecture proposal | [Repository modernization blueprint](architecture/repository-modernization/README.md) | Unadopted 2 November proposal for the web tree only; needs an owner decision. |
| Database migrations | [Migration operations](../scripts/README.md#database-migrations) | SQL-authoritative deployment, verified migration transport, and Prisma derivation. |
| Launch operations | [Owner checklist](runbooks/LAUNCH-CHECKLIST.md), [security audit index](security/audit/README.md) | Operational checklist and dated security history; reverify external-console status when using it. |

## Feature indexes and reference sets

- [Planner](planner/README.md): Planning Studio, Student Workspace, and AI-first architecture contracts; versioned requirements are design inputs rather than proof of present behavior.
- [Landing companion](landing-companion/README.md), [pixel companion](pixel-companion/README.md), and [SVG capability work](svg-companion/README.md): companion contracts and capability references.
- [Pixel Display](pixel-display/README.md): the logical pixel-matrix engine — [Pixel Display contract](pixel-display/pixel-display-contract.md) and [authoring guide](pixel-display/authoring-guide.md).
- [Onboarding](onboarding/README.md), [System Hub](system-hub/README.md), [Subjects](subjects/README.md), and [Progression](progression/README.md): feature contracts and entry points.
- [Performance](performance/README.md), [security](security/audit/README.md), and [scaling research](research/spikes/scaling-research-report.md): audits, experiments, and research retained in useful existing locations.

Historical phase reports and evidence dumps were pruned during repository hygiene cleanup (preserved in Git history). Executable writers still use `.browser-qa/`, [the Planner corpus output](planner/corpus/planner-phase5-corpus-results.json), and some `scratch/` paths.

## Rules for future documentation

1. Do not place generated reports in the repository root. Use `documentation/<feature>/reports/<task-or-phase>/`.
2. Put QA evidence beside its report, preferably in `evidence/`. Respect established feature evidence directories and executable output paths; repair writers and references before any deliberate migration.
3. Put current behavior in canonical/current documentation; preserve useful existing contract and specification locations and link them here.
4. Historical reports are not automatically the source of truth. Keep task-era findings, commands, and limitations intact.
5. When a feature changes substantially, update its current documentation.
6. Source art, runtime assets, application data, fixtures, and product/source files are not documentation clutter. Source/reference artwork lives in `assets/`; runtime assets live in `public/`.
