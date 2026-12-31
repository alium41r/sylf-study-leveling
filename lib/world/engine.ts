/**
 * The running world: one canvas, one loop, and the parts of Sylf World joined together. Everything here is about order:
 * what loads first, what happens each frame, and what is written down when something changes.
 */
import * as THREE from "three";
import { createTrail, type Trail } from "./actors/trail";
import { createAvatar, type AvatarActor } from "./actors/avatar";
import { parseLook } from "./actors/looks";
import { createWorldAudio, type AmbienceFrame } from "./audio";
import { defaultBuildUi } from "./build/session";
import { beginStory, buy, clearBackup, finishChapter, finishJob, finishQuest, leaveJob, lightCandle, loadWorld, readBackup, reconcile, saveWorld, takeJob, writeBackup } from "./client";
import { ISLAND_NAMES, type AvatarLook, type Bag, type GuideStep, type Interactable, type IslandBuild, type IslandId, type PlacedProp, type Pet, type SeatSpot, type Vec3, type VoxelGrid, type Whereabouts, type WorldDoc, type WorldEngine, type WorldLoad, type WorldPlace, type WorldProgress, type WorldSettings, type WorldUiState } from "./contracts";
import { DOC_LIMITS, GUIDE_STEPS, defaultDoc, parseWorldDoc } from "./doc";
import { createActions, failed } from "./engine/actions";
import { chimneyOf } from "./engine/chimney";
import { createHangingLamps, type HangingLamps } from "./engine/lamps";
import { moodFor } from "./engine/chapter";
import { createCompany, type Company } from "./engine/company";
import { createCompanion, type Companion } from "./engine/pet";
import { HOMEWARD, LISTEN, createStage, type Stage } from "./engine/stage";
import { arrivalScript, closeScript, createMemory, createTeller, openScript, owed, rankScript, waitScript, type Script } from "./engine/story";
import { allowance, balance, bill } from "./economy";
import { chunkSize, type MadeIsland } from "./engine/islands";
import { createIslandLoader } from "./engine/loader";
import { createMaps } from "./engine/maps";
import { createViewport } from "./engine/view";
import { createUploader, warmUp } from "./engine/warmup";
import { createBuilder, type Builder } from "./engine/build";
import { createChunkRenderer } from "./engine/chunks";
import { createColumnEffects } from "./engine/columns";
import { clearDraft, readDraft, writeDraft } from "./engine/drafts";
import { clearTheView, createArrivalFraming } from "./engine/framing";
import { blockUnder, footfall, islandAt, seatFor, standSpot, stepSound } from "./engine/explore";
import { createPropRenderer, lampsOf, solidBoxes } from "./engine/props";
import { PRESETS, createQualityGovernor } from "./engine/quality";
import { createSaver } from "./engine/saver";
import { createStore } from "./engine/store";
import { BLUEPRINTS } from "./gen/blueprints";
import { FAR_LAMP, STORY_SYLVIE } from "./gen/story-spots";
import { BLOCKS } from "./blocks";
import { BLOCK_SETS, isOwned, itemOf } from "./market/catalog";
import type { CompanyState, CompanyStudy } from "./company/types";
import { createFollowCamera } from "./play/camera";
import { createController, type ControllerEnv, type MoveIntent } from "./play/controller";
import { createDeskCamera } from "./play/deskCamera";
import { createInput, type Input, type KeyPress } from "./play/input";
import { pickInteractable } from "./play/interact";
import { createEnvironment, type Environment } from "./render/environment";
import type { LampPoint } from "./render/lighting";
import { REGIONS, regionOf, sharedUniforms } from "./render/material";
import { createSkyLanterns, createSmoke, createTreePetals, type Ornament, type Smoke, type TreePetals } from "./render/petals";
import { LETTER_LIMIT, PROMISE_LIMIT } from "./story/chapters";
import { DEEDS, allDone, liveTasks } from "./story/progress";
import { groundBelow, isClear, type SolidBox, type Solids } from "./voxel/physics";
import { raycastGrids } from "./voxel/raycast";

export interface WorldEngineOptions { load: WorldLoad; settings: WorldSettings; userKey: string }

type LowerIsland = "library" | "market";
const LOWER: readonly LowerIsland[] = ["library", "market"];
/** Invisible walls across the stair heads until the island below is there to walk down to. */
const BARRIERS: Record<LowerIsland, SolidBox> = {
  library: { x0: -25, y0: -1, z0: 29, x1: -19, y1: 4, z1: 29.5 },
  market: { x0: 19, y0: -1, z0: 28, x1: 25, y1: 4, z1: 28.5 },
};
const FADE = 0.25;
/** Prop boxes narrower than this never push the camera in. */
const THIN = 0.8;
const TOAST_SECONDS = 3.5;
const CHUNK_BUDGET_MS = 6;
const COMPILE_LIMIT_MS = 4000;
const DRAFT_WRITE_MS = 400;
/** Keepalive requests are refused by browsers above 64 KiB. */
const KEEPALIVE_LIMIT = 60_000;

/** The Market's set a block is sold in, or null for the free ones. */
const setOf = (block: number | undefined): string | null => {
  const key = block === undefined ? undefined : BLOCKS[block]?.key;
  return (key && Object.keys(BLOCK_SETS).find((sku) => BLOCK_SETS[sku].includes(key))) || null;
};
/** The crown of the golden tree, where its leaves fall from. */
const CROWN = { x: 1, y: 14.5, z: -23 };
const UNOWNED = "That is not yours yet. The merchant sells it: press K for the Market.";

const nextTask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export function createWorldEngine(canvas: HTMLCanvasElement, { load, settings: given, userKey }: WorldEngineOptions): WorldEngine {
  let settings: WorldSettings = { ...given };

  /* ── The document ── */
  const blank = (): WorldDoc => defaultDoc(`${load.player.name}'s island`);
  const backup = readBackup(userKey);
  const chosen = reconcile(load, backup);
  if (chosen.use === "server" && chosen.drop) clearBackup(userKey);
  let doc: WorldDoc = chosen.use === "device" ? chosen.doc : chosen.use === "choose" ? chosen.device : (load.doc ?? blank());

  const earned = { studyMinutes: load.player.studyMinutes, level: load.player.level };
  let serverAllowance: Bag = load.allowance;
  let serverEchoes: readonly string[] = load.doc?.echoes ?? [];
  /** What the server last granted, plus anything found since. */
  const allowanceNow = (): Bag => {
    const found = allowance({ ...earned, echoes: doc.echoes }).lumen - allowance({ ...earned, echoes: serverEchoes }).lumen;
    return { ...serverAllowance, lumen: serverAllowance.lumen + Math.max(0, found) };
  };
  /* ── The story, as the server counts it ── */
  let serverProgress: WorldProgress = load.progress;
  /** With what has been done since the last save. */
  const storyNow = (): WorldProgress => {
    if (serverProgress.chapter > 7) return serverProgress;
    const tasks = liveTasks(serverProgress, doc);
    return { ...serverProgress, tasks, ready: serverProgress.startedAt !== null && serverProgress.levelMet && allDone(tasks) };
  };
  /** The last copy the server took, so only what is new is ever taken back. */
  let lastSaved: WorldDoc | null = load.doc;

  const guideState = (): GuideStep[] => GUIDE_STEPS.map((step) => ({ ...step, done: doc.guide.includes(step.id) }));

  /* ── The interface's state ── */
  const store = createStore<WorldUiState>({
    phase: "loading",
    progress: 0,
    progressLabel: "Opening the gate",
    error: null,
    mode: "explore",
    paused: false,
    island: null,
    prompt: null,
    dialog: null,
    toast: null,
    save: chosen.use === "choose" ? "conflict" : "saved",
    bag: balance(allowanceNow(), bill(doc)),
    allowance: allowanceNow(),
    echoes: [...doc.echoes],
    guide: guideState(),
    sky: "day",
    weather: "clear",
    time: 0.5,
    gliding: false,
    settings,
    build: defaultBuildUi(),
    name: doc.name,
    avatar: doc.avatar,
    wear: doc.wear,
    promise: doc.promise,
    letter: doc.letter,
    pet: doc.pet,
    petCard: false,
    seated: false,
    desk: null,
    friends: [],
    waves: 0,
    story: storyNow(),
    scene: null,
    busy: false,
    panelRequest: null,
    savedBlueprints: doc.blueprints.map(({ id, name }) => ({ id, name })),
    fps: 60,
  });

  let toastId = 0;
  let toastLeft = 0;
  const toast = (text: string, tone: "plain" | "good" | "warn" = "plain"): void => {
    toastLeft = TOAST_SECONDS;
    store.set({ toast: { id: ++toastId, text, tone } });
  };

  /* ── Renderer and scene ── */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
  const chunks = createChunkRenderer(scene);
  const props = createPropRenderer(scene);
  const columns = createColumnEffects(scene);
  const governor = createQualityGovernor(settings.quality);
  const audio = createWorldAudio();
  audio.setVolume(settings.volume, settings.muted);

  let env: Environment | null = null;
  let avatar: AvatarActor | null = null;
  let companion: Companion | null = null;
  let theatre: Stage | null = null;
  let petals: TreePetals | null = null;
  let lanterns: Ornament | null = null;
  let smoke: Smoke | null = null;
  let hanging: HangingLamps | null = null;
  const company: Company = createCompany(scene);
  let trail: { id: string; actor: Trail } | null = null;
  const trailState = { position: { x: 0, y: 0, z: 0 } as Vec3, moving: false, gliding: false, reducedMotion: false };
  /** The home island's live grid, and its cells as generated. */
  let home: { grid: VoxelGrid; base: Uint8Array } | null = null;
  let builder: Builder | null = null;
  let input: Input | null = null;
  let insets = { top: 0, right: 0, bottom: 0, left: 0 };

  /* ── Islands ── */
  const builds = new Map<IslandId, IslandBuild>();
  const solids: Solids = { grids: [], boxes: [] };
  /** The camera sees past posts and poles: pulling in for one would jolt the view. */
  const cameraSolids: Solids = { grids: solids.grids, boxes: [] };
  const interactables: Interactable[] = [];
  const lamps: LampPoint[] = [];
  const environment: ControllerEnv = {
    water: [],
    columns: [],
    arrival: { x: 0, y: 0, z: 4, yaw: 0 },
    reducedMotion: settings.reducedMotion,
    isPlayerMade(x, y, z) {
      if (!home) return false;
      const { grid } = home;
      const cx = Math.floor((x - grid.origin.x) / grid.cell);
      const cy = Math.floor((y - grid.origin.y) / grid.cell);
      const cz = Math.floor((z - grid.origin.z) / grid.cell);
      if (cx < 0 || cy < 0 || cz < 0 || cx >= grid.nx || cy >= grid.ny || cz >= grid.nz) return false;
      const i = cx + grid.nx * (cz + grid.nz * cy);
      return grid.data[i] !== home.base[i];
    },
  };
  const homeProps = (): PlacedProp[] => builder?.session.props() ?? [];
  const controller = createController(solids, environment.arrival);
  const maps = createMaps((id) => {
    const build = builds.get(id);
    // Home as it stands: the live ground, and the person's objects.
    return build && id === "home" ? { ...build, props: homeProps() } : (build ?? null);
  });
  const where: Whereabouts = { x: 0, z: 0, yaw: 0, pet: null, petIsland: null };
  const petAt = { x: 0, z: 0 };
  const follow = createFollowCamera(camera);
  const deskView = createDeskCamera(camera);
  const framing = createArrivalFraming(follow);
  const viewport = createViewport(camera);
  /** How far the person has turned to face whoever is looking, from 0 to 1. */
  let facing = 0;

  /** Everything that depends on where objects stand: collisions and lamps. */
  /** One cell at a time to the chunk renderer, without an array for each. */
  const cell = [0];
  const refreshProps = (): void => {
    solids.boxes.length = 0;
    lamps.length = 0;
    for (const [id, build] of builds) {
      const standing = id === "home" ? homeProps() : build.props;
      for (const prop of standing) solidBoxes(prop, solids.boxes);
      lampsOf(standing, lamps);
    }
    dropUnlit();
    for (const id of LOWER) if (!builds.has(id)) solids.boxes.push(BARRIERS[id]);
    cameraSolids.boxes.length = 0;
    for (const box of solids.boxes) if (Math.min(box.x1 - box.x0, box.z1 - box.z0) >= THIN) cameraSolids.boxes.push(box);
    env?.setLamps(lamps);
  };

  /* ── What the story has lit ── */
  let worldMood = moodFor(serverProgress.chapter, serverProgress.startedAt !== null);
  let easing = false;
  /** Smoke rises from the cottage's chimney once it stands and the story has come that far. */
  function placeSmoke(): void {
    smoke?.set(worldMood.smoke && home && builder && doc.guide.includes("starter-cottage") ? chimneyOf(builder.session.toDoc(), home.grid) : null);
  }
  /** Lamps the story has not reached give no light. Indoor ones always do, so nobody sits in the dark. */
  function dropUnlit(): void {
    for (let i = lamps.length - 1; i >= 0; i--) {
      const region = regionOf(lamps[i].x, lamps[i].y, lamps[i].z);
      const outdoors = region === REGIONS.plaza || region === REGIONS.bridges;
      if (worldMood.lit[region] === 0 || (outdoors && worldMood.lit[region] < 1)) lamps.splice(i, 1);
    }
  }
  const lit = sharedUniforms.uLit.value;
  const crown = sharedUniforms.uTree.value;
  const drain = sharedUniforms.uDrain;
  /** Moves the lights towards where the story has got to: over a few seconds, or at once when `dt` is 0. */
  const settleLight = (dt: number): void => {
    const k = dt > 0 ? 1 - Math.exp(-dt * 0.9) : 1;
    const { tree } = worldMood;
    let left = Math.max(Math.abs(tree.dim - crown.x), Math.abs(tree.bare - crown.z), Math.abs(worldMood.drain - drain.value));
    for (let i = 0; i < lit.length; i++) {
      lit[i] += (worldMood.lit[i] - lit[i]) * k;
      left = Math.max(left, Math.abs(worldMood.lit[i] - lit[i]));
    }
    crown.x += (tree.dim - crown.x) * k;
    crown.y += (tree.glow - crown.y) * k;
    crown.z += (tree.bare - crown.z) * k;
    crown.w += (tree.brown - crown.w) * k;
    props.thin(crown.z);
    drain.value += (worldMood.drain - drain.value) * k;
    easing = left > 0.005;
  };
  const applyMood = (atOnce = false): void => {
    const next = moodFor(serverProgress.chapter, serverProgress.startedAt !== null);
    const brighter = next.lit.some((value, i) => value > worldMood.lit[i]);
    worldMood = next;
    env?.setTone(next.gloom, next.haze, atOnce ? "once" : undefined);
    petals?.set(next.petals);
    placeSmoke();
    refreshProps();
    if (atOnce) settleLight(0);
    else {
      easing = true;
      if (brighter) audio.play("lamp");
    }
  };

  const addIsland = ({ build, meshes, map }: MadeIsland): void => {
    builds.set(build.id, build);
    if (map) maps.keep(build.id, map);
    if (build.id === "home") maps.props(homeProps());
    // The lamps over the tables are drawn apart, so they can be put out of the way.
    if (build.id === "library") hanging = createHangingLamps(scene, build.grids);
    for (const [i, grid] of build.grids.entries()) {
      chunks.add(grid, chunkSize(build.id), meshes?.[i]);
      const lifted = build.id === "library" ? hanging?.taken.get(grid) : undefined;
      if (lifted) chunks.markCells(grid, lifted);
      solids.grids.push(grid);
    }
    props.set(build.id, build.id === "home" ? homeProps() : build.props);
    environment.water = [...environment.water, ...build.water];
    environment.columns = [...environment.columns, ...build.columns];
    for (const column of build.columns) columns.add(column);
    interactables.push(...build.interactables);
    if (build.id === "dawnreach") interactables.push({ id: "sylvie", kind: "book", ...STORY_SYLVIE, radius: 1.5, prompt: "Talk with Sylvie" });
    refreshProps();
  };

  const islands = createIslandLoader();
  const uploader = createUploader();
  const loadLower = async (id: LowerIsland): Promise<void> => {
    const made = await islands.load(id);
    if (disposed || dead || builds.has(id)) return;
    const already = scene.children.length;
    addIsland(made);
    uploader.add(scene.children.slice(already));
    redraw();
  };

  /* ── Saving ── */
  const snapshot = (): WorldDoc => (builder ? { ...doc, ...builder.session.toDoc() } : doc);

  const saver = createSaver({
    revision: chosen.use === "device" && backup ? backup.revision : load.revision,
    theirs: chosen.use === "choose" ? { doc: load.doc, revision: load.revision } : null,
    snapshot,
    backup: (next, revision) => writeBackup(userKey, next, revision),
    send(next, revision) {
      // The server refuses anything that would lose content when read, so that never leaves the device.
      const parsed = parseWorldDoc(next);
      if (!parsed || parsed.problems.length) return Promise.resolve({ status: "unavailable" });
      return saveWorld(userKey, next, revision).then((outcome) => {
        if (outcome.status === "saved") lastSaved = next;
        return outcome;
      });
    },
    onState(save) {
      store.set({ save });
      if (save === "failed") toast("Sylf could not save this. It is kept on this device.", "warn");
    },
    onOverBudget: () => toast("Sylf could not save this: not enough materials.", "warn"),
    onNotOwned: (items) => takeBack(new Set(items)),
  });
  if (chosen.use === "device") saver.dirty();

  const changed = (): void => saver.dirty();

  const publishStory = (): void => store.set({ story: storyNow() });

  const complete = (id: string): void => {
    if (!DEEDS.has(id) || doc.guide.includes(id)) return;
    doc = { ...doc, guide: [...doc.guide, id] };
    store.set({ guide: guideState() });
    publishStory();
    if (id === "starter-cottage") placeSmoke();
    changed();
  };

  /** What the interface shows of the island's materials and tools. */
  const publishEconomy = (): void => {
    if (!builder) return;
    const allow = allowanceNow();
    followDraft();
    store.set({ allowance: allow, bag: balance(allow, builder.session.bill()), build: buildState() });
  };
  const publishDesigns = (): void => {
    if (builder) store.set({ savedBlueprints: builder.session.toDoc().blueprints.map(({ id, name }) => ({ id, name })) });
  };

  const built = (): void => {
    builder?.noteChange();
    if (store.get().mode === "build") complete("place-something");
    redraw();
  };

  /** Puts the clothes, the glider and the trail of `doc.wear` on. */
  const dress = (): void => {
    avatar?.setWear(doc.wear);
    const id = doc.wear.trail;
    if (!avatar || id === (trail?.id ?? null)) return;
    if (trail) {
      scene.remove(trail.actor.group);
      trail.actor.dispose();
    }
    trail = id ? { id, actor: createTrail(id) } : null;
    if (trail) scene.add(trail.actor.group);
  };

  /** Redraws everything from another copy of the island. */
  const adopt = (next: WorldDoc): void => {
    doc = next;
    if (home && builder) {
      builder.reload(doc);
      chunks.markAll(home.grid);
      maps.redraw();
      props.set("home", homeProps());
      refreshProps();
    }
    dress();
    avatar?.setLook(doc.avatar);
    companion?.setWear(doc.pet.wear);
    publishEconomy();
    publishDesigns();
    store.set({ name: doc.name, pet: doc.pet, wear: doc.wear, avatar: doc.avatar, promise: doc.promise, letter: doc.letter, echoes: [...doc.echoes], guide: guideState() });
    publishStory();
  };

  /** The server says these are not owned: put back whatever of them is new since the last save. */
  const takeBack = (lost: ReadonlySet<string>): boolean => {
    const current = snapshot();
    const kept = <T extends { id: string }>(list: T[], before: readonly T[] | undefined, sku: (entry: T) => string): T[] => {
      const had = new Set(before?.map((entry) => entry.id));
      return list.filter((entry) => had.has(entry.id) || !lost.has(sku(entry)));
    };
    const wear = { ...current.wear };
    for (const slot of Object.keys(wear) as (keyof typeof wear)[]) {
      const item = wear[slot];
      if (item && lost.has(item)) wear[slot] = null;
    }
    const next: WorldDoc = {
      ...current,
      wear,
      // Single blocks cannot be picked out again, so block changes since the last save are undone together.
      edits: [...lost].some((sku) => sku.startsWith("blocks:")) ? (lastSaved?.edits ?? "") : current.edits,
      pet: { ...current.pet, wear: current.pet.wear.filter((item) => !lost.has(item)) },
      props: kept(current.props, lastSaved?.props, (prop) => `prop:${prop.kind}`),
      projects: kept(current.projects, lastSaved?.projects, (project) => `design:${project.blueprint}`),
    };
    if (JSON.stringify(next) === JSON.stringify(current)) return false;
    if (store.get().mode === "build") exitBuild("keep");
    adopt(next);
    toast("Some of that is not yours yet, so it was put back. The merchant sells it.", "warn");
    return true;
  };

  /* ── Drafts ── */
  /** A draft from an earlier visit that nobody has decided on. It is left alone until they do. */
  let stored = readDraft(userKey);
  let drafting = false;
  let draftTimer: ReturnType<typeof setTimeout> | null = null;
  const writeOpenDraft = (): void => {
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = null;
    const island = builder?.session.draftDoc();
    const cells = builder?.session.ui.pending?.cells;
    if (island && cells && !stored) writeDraft(userKey, { island, cells, savedAt: Date.now() });
  };
  /** Follows the session: writes while a draft is open, forgets the copy once it is kept or discarded. */
  const followDraft = (): void => {
    if (!builder) return;
    const open = builder.session.ui.draft;
    if (open && builder.session.ui.pending) draftTimer ??= setTimeout(writeOpenDraft, DRAFT_WRITE_MS);
    else if (drafting && !stored) clearDraft(userKey);
    drafting = open;
  };
  const buildState = (): WorldUiState["build"] => ({ ...builder!.session.ui, resumable: stored && { cells: stored.cells, savedAt: stored.savedAt } });
  const settleStored = (resume: boolean): void => {
    if (!stored || !builder) return;
    const { island } = stored;
    stored = null;
    clearDraft(userKey);
    if (resume) {
      const dropped = builder.session.resumeDraft(island);
      if (dropped.length) toast(dropped.join(". "), "warn");
    }
    store.set({ build: buildState() });
  };

  /* ── Time ── */
  const timers: { at: number; run: () => void }[] = [];
  let elapsed = 0;
  const after = (seconds: number, run: () => void): void => void timers.push({ at: elapsed + seconds, run });

  let fading = false;
  const fade = (midway: () => void): void => {
    if (fading) return;
    fading = true;
    // An open card holds time still, and the fade with it.
    if (store.get().dialog) store.set({ dialog: null });
    canvas.style.transition = `opacity ${FADE}s`;
    canvas.style.opacity = "0";
    after(FADE, () => {
      midway();
      canvas.style.opacity = "1";
      fading = false;
    });
  };

  const followTarget = { position: controller.position, yaw: 0, velocity: controller.velocity, grounded: true, gliding: false, turnRate: 0 };
  const target = () => {
    followTarget.yaw = controller.yaw;
    followTarget.grounded = controller.grounded;
    followTarget.gliding = controller.motion.gliding;
    followTarget.turnRate = controller.motion.turnRate;
    return followTarget;
  };

  /* ── Exploring ── */
  const petSpot: Interactable = { id: "pet", kind: "dragon", x: 0, y: -999, z: 0, radius: 2, prompt: "" };
  let current: Interactable | null = null;
  let seated: SeatSpot | null = null;
  let seatId: string | null = null;
  /** Where they were standing when they sat down. */
  const satFrom: Vec3 = { x: 0, y: 0, z: 0 };
  let island: IslandId = "dawnreach";
  let walked = 0;
  let wasGliding = false;
  let wasInColumn = false;
  let wasInWater = false;

  /** The study clock at the desk, as the timer last reported it. */
  let study: CompanyStudy | null = null;
  /** Places nobody is sitting in. Islands add to the list as they are raised, so it is worked out again when it has grown. */
  let taken = new Set<string>();
  let vacantOf = { count: -1, taken, list: interactables as readonly Interactable[] };
  const vacant = (): readonly Interactable[] => {
    if (!taken.size) return interactables;
    if (vacantOf.count !== interactables.length || vacantOf.taken !== taken) {
      vacantOf = { count: interactables.length, taken, list: interactables.filter((item) => !taken.has(item.id)) };
    }
    return vacantOf.list;
  };
  let met = false;
  const publishFriends = (): void => {
    taken = company.taken();
    store.set({ friends: company.list });
  };
  /** No longer sitting. Where they stand afterwards is up to the caller. */
  const unseat = (): void => {
    seated = null;
    seatId = null;
    if (store.get().seated || store.get().desk) store.set({ seated: false, desk: null });
  };
  /** Stands up on free floor, not inside the furniture. */
  const standUp = (): void => {
    if (!seated) return;
    const spot = standSpot(solids, seated, satFrom);
    controller.teleport(spot.x, spot.y + 0.02, spot.z, seated.yaw);
    unseat();
    redraw();
  };
  const sit = (item: Interactable): void => {
    const at = islandAt(item);
    seatId = item.id;
    seated = seatFor(item, at === "home" ? homeProps() : (builds.get(at)?.props ?? []));
    Object.assign(satFrom, controller.position);
    controller.motion.pose = seated.pose;
    controller.sit(seated);
    store.set({ seated: true, desk: null });
  };
  /** Sits down to study. The timer opens a moment later, once they can be seen in the chair. */
  const sitToStudy = (item: Interactable): void => {
    sit(item);
    const desk = { id: item.id, title: item.title ?? ISLAND_NAMES[islandAt(item)] };
    after(settings.reducedMotion ? 0 : 0.45, () => {
      if (seatId === item.id && store.get().mode === "explore") store.set({ desk, prompt: null, petCard: false });
    });
  };

  /* ── The pet ── */
  const setPet = (patch: Partial<Pet>): void => {
    doc = { ...doc, pet: { ...doc.pet, ...patch } };
    store.set({ pet: doc.pet });
    changed();
    redraw();
  };
  const greetPet = (): void => {
    companion?.greet();
    controller.gesture("wave");
    audio.play("dragon");
    complete("greet-pet");
  };
  const behind: Vec3 = { x: 0, y: 0, z: 0 };
  const tellPet = (what: Parameters<WorldEngine["tellPet"]>[0]): void => {
    if (!companion || store.get().phase !== "ready") return;
    const { name } = doc.pet;
    const { position } = controller;
    const near = companion.present && companion.position.distanceTo(position as THREE.Vector3) < 8;
    if (what === "greet") {
      greetPet();
      toast(`${name} is happy to see you.`);
    } else if (what === "sit") {
      const at = companion.present ? companion.position : position;
      const floor = groundBelow(solids, at.x, at.y + 0.5, at.z, 30) ?? position.y;
      const spot = { island: companion.present ? companion.island(doc.pet, island) : island, x: at.x, y: floor, z: at.z };
      setPet({ mode: "sit", at: spot });
      toast(`${name} will wait here.`);
    } else if (what === "home") {
      setPet({ mode: "home", at: null });
      toast(`${name} is heading home.`);
    } else {
      setPet({ mode: "follow", at: null });
      toast(near ? `${name} is coming with you.` : `${name} is on the way.`);
      // From far off it turns up behind the camera a moment later, and trots up from there.
      if (!near)
        after(1, () => {
          if (doc.pet.mode !== "follow") return;
          behind.x = controller.position.x + Math.sin(follow.yaw) * 7;
          behind.z = controller.position.z + Math.cos(follow.yaw) * 7;
          behind.y = groundBelow(solids, behind.x, controller.position.y + 1, behind.z, 3) ?? controller.position.y;
          companion?.bring(behind, settings.reducedMotion);
        });
    }
  };

  /* ── The story ── */
  const memory = createMemory(userKey, load.progress.chapter, load.progress.startedAt !== null);
  const teller = createTeller(() => ({ name: load.player.name, pet: doc.pet.name, promise: doc.promise }));
  let skipping = false;
  /** A scene has had the camera and has not yet given it back. */
  let staged = false;
  /** Turns the person to clear ground before the camera returns to their shoulder. */
  const handBack = (): void => {
    staged = false;
    if (store.get().mode === "build") return;
    const { x, y, z } = controller.position;
    controller.teleport(x, y, z, HOMEWARD);
    follow.snap(target(), cameraSolids);
  };
  const publishScene = (): void => {
    if (teller.scene()) staged ||= store.get().mode !== "build";
    else if (staged) handBack();
    store.set({ scene: store.get().mode === "build" ? null : teller.scene() });
    redraw();
  };
  const atTree = (): boolean => Math.abs(controller.position.y - LISTEN.y) < 1.5 && Math.hypot(controller.position.x - LISTEN.x, controller.position.z - LISTEN.z) < 4;
  /** Brings the person to where Sylvie is. */
  const carry = (): void => {
    controller.teleport(LISTEN.x, LISTEN.y, LISTEN.z, LISTEN.yaw);
    unseat();
    island = "dawnreach";
    follow.snap(target(), cameraSolids);
    if (doc.pet.mode === "follow") companion?.bring({ x: LISTEN.x - 1.2, y: LISTEN.y, z: LISTEN.z + 1.2 }, settings.reducedMotion);
    store.set({ island });
  };
  /** Tells a scene, going there first through the usual fade. `atOnce` while nothing has been shown yet. */
  const tell = (script: Script | null, done?: () => void, atOnce = false): void => {
    if (!script) return done?.();
    const quiet = !teller.scene();
    teller.play(script, done);
    store.set({ prompt: null, petCard: false, dialog: null });
    current = null;
    if (quiet && store.get().mode !== "build" && !atTree()) {
      if (atOnce) carry();
      else fade(() => {
        chunks.process(Infinity, camera.position);
        carry();
      });
    }
    publishScene();
  };
  const tellOpen = (chapter: number, atOnce = false): void => tell(openScript(chapter, !!doc.promise), () => memory.tell(`open:${chapter}`), atOnce);

  const arrival = (atOnce = false): void => {
    env?.setSky("dusk");
    theatre?.show(false, true);
    tell(arrivalScript(), () => {
      env?.setSky(settings.sky);
      theatre?.show(true);
      if (serverProgress.startedAt !== null) return;
      // Asked in the background: the chapter's first words need not wait for it.
      void act(beginStory);
      if (skipping) memory.tell("open:1");
      else tellOpen(1);
    }, atOnce);
  };

  /** A chapter that has come within reach is introduced. */
  const introduce = (atOnce = false): void => {
    const chapter = owed(serverProgress, memory.heard);
    if (chapter !== null && !teller.scene()) tellOpen(chapter, atOnce);
  };

  /* ── Buying, the story and jobs ── */
  const act = createActions({
    saver: { flush: () => saver.flush(), get pending() { return saver.pending; } },
    isBusy: () => store.get().busy,
    setBusy(busy) {
      store.set({ busy });
      redraw();
    },
    closed: () => disposed,
    apply(answer) {
      const rank = serverProgress.chapter > 7 ? serverProgress.rank : null;
      const chapter = serverProgress.chapter;
      serverProgress = answer.progress;
      serverAllowance = answer.allowance;
      if (!saver.pending) serverEchoes = [...doc.echoes];
      builder?.session.setAllowance(allowanceNow());
      publishEconomy();
      publishStory();
      // A finished chapter's change is played later, with the camera on the tree.
      if (serverProgress.chapter === chapter) applyMood();
      if (rank && serverProgress.rank !== rank) tell(rankScript(serverProgress.rank));
    },
  });

  /* ── Photos ── */
  const PHOTO_TYPE = document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp") ? "image/webp" : "image/jpeg";
  /** One frame at photo size, without the build overlays. The screen's own frame is drawn again before anything is shown. */
  const takePhoto = (): Promise<Blob | null> => {
    if (disposed || dead || store.get().phase !== "ready") return Promise.resolve(null);
    const width = Math.min(1920, renderer.capabilities.maxTextureSize);
    const ratio = renderer.getPixelRatio();
    const size = renderer.getSize(new THREE.Vector2());
    const aspect = camera.aspect;
    const lens = camera.view?.enabled ? { ...camera.view } : null;
    const overlay = builder?.overlay;
    const shown = overlay?.visible ?? false;
    return new Promise((resolve) => {
      try {
        if (overlay) overlay.visible = false;
        renderer.setPixelRatio(1);
        renderer.setSize(width, Math.round((width * 9) / 16), false);
        camera.clearViewOffset();
        camera.aspect = 16 / 9;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        canvas.toBlob(resolve, PHOTO_TYPE, 0.92);
      } catch (error) {
        console.error(error);
        resolve(null);
      } finally {
        if (overlay) overlay.visible = shown;
        renderer.setPixelRatio(ratio);
        renderer.setSize(size.x, size.y, false);
        camera.aspect = aspect;
        if (lens) camera.setViewOffset(lens.fullWidth, lens.fullHeight, lens.offsetX, lens.offsetY, lens.width, lens.height);
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      }
    });
  };

  const wave = (): void => {
    if (store.get().phase !== "ready" || store.get().mode !== "explore") return;
    controller.gesture("wave");
    store.set({ waves: store.get().waves + 1 });
  };

  const open = (panelRequest: WorldPlace): void => {
    audio.play(panelRequest === "book" ? "page" : "ui");
    store.set({ panelRequest });
  };

  const interact = (): void => {
    const state = store.get();
    if (state.mode !== "explore" || state.phase !== "ready" || state.dialog || state.scene || !current) return;
    const item = current;
    const title = item.title ?? ISLAND_NAMES[island];
    const text = item.text ?? "";
    if (item.kind === "dragon") {
      greetPet();
      store.set({ petCard: true, prompt: null });
    } else if (item.kind === "book") {
      // The last thing asked: the book goes back where it was found.
      if (item.id === "story-book" && serverProgress.chapter === 7 && doc.letter && !doc.guide.includes("set-book")) {
        complete("set-book");
        audio.play("page");
        toast("You leave the book under the lamp.", "good");
      } else open("book");
    } else if (item.kind === "merchant" || item.kind === "market-board") open("market");
    else if (item.kind === "locker") open("locker"); else if (item.kind === "bench") {
      sit(item);
    } else if (item.kind === "study-desk") {
      sitToStudy(item);
    } else if (item.kind === "friend") {
      wave();
    } else if (item.kind === "echo") {
      if (!doc.echoes.includes(item.id)) {
        const before = allowanceNow().lumen;
        doc = { ...doc, echoes: [...doc.echoes, item.id] };
        const gained = allowanceNow().lumen - before;
        store.set({ echoes: [...doc.echoes] });
        publishEconomy();
        builder?.session.setAllowance(allowanceNow());
        toast(gained > 0 ? `Echo found. ${gained} lumen added.` : "Echo found.", "good");
        complete("find-echo");
        publishStory();
        changed();
      }
      audio.play("echo");
      companion?.wonder();
      store.set({ dialog: { kind: "echo", title, text, echo: item.id } });
    } else {
      if (item.id === "far-lamp") complete("far-lamp");
      audio.play("ui");
      store.set({ dialog: { kind: "text", title, text } });
    }
  };

  const arrive = (to: IslandId): void => {
    const spot = builds.get(to)!.arrival;
    controller.teleport(spot.x, spot.y, spot.z, spot.yaw);
    unseat();
    framing.arrive(to, target(), cameraSolids);
    viewport.update(1, framing.lift);
    // A follower waits a little ahead and to one side.
    if (doc.pet.mode === "follow") companion?.bring({ x: spot.x - Math.sin(spot.yaw) * 0.8, y: spot.y, z: spot.z - Math.cos(spot.yaw) * 0.8 }, settings.reducedMotion);
  };

  const travel = (to: IslandId): void => {
    if (store.get().phase !== "ready" || store.get().scene) return;
    store.set({ petCard: false });
    if (store.get().mode === "build" && !exitBuild()) return toast("Keep or discard your draft first.", "warn");
    const leave = (): void =>
      fade(() => {
        // The screen is dark, so anything still waiting to be meshed can be built at once.
        chunks.process(Infinity, camera.position);
        arrive(to);
      });
    if (builds.has(to)) leave();
    else if (to === "library" || to === "market") {
      void loadLower(to)
        .then(() => {
          if (builds.has(to)) leave();
        })
        .catch(() => toast(`${ISLAND_NAMES[to]} could not be raised. Try again.`, "warn"));
    }
  };

  /** Runs once an island stands, raising it first if it has to be. */
  const whenRaised = (to: IslandId, then: () => void): void => {
    if (builds.has(to)) then();
    else if (to === "library" || to === "market") {
      void loadLower(to)
        .then(() => {
          if (builds.has(to)) then();
        })
        .catch(() => toast(`${ISLAND_NAMES[to]} could not be raised. Try again.`, "warn"));
    }
  };
  /** Fades to somewhere, unless a story or an undecided draft holds the person here. */
  const goTo = (to: IslandId, midway: () => void): void => {
    const state = store.get();
    if (state.phase !== "ready" || state.scene) return;
    store.set({ petCard: false });
    if (state.mode === "build" && !exitBuild()) return toast("Keep or discard your draft first.", "warn");
    whenRaised(to, () =>
      fade(() => {
        unseat();
        midway();
        chunks.process(Infinity, camera.position);
      }));
  };

  /** Across from a friend who is studying, or at the big tables where there is room for company, or at any desk left in the Library. */
  function takeDesk(): void {
    if (store.get().desk) return;
    goTo("library", () => {
      const free = vacant().filter((item) => item.kind === "study-desk" && item.id.startsWith("library-") && item.seat);
      const friend = interactables.find((item) => item.kind === "study-desk" && item.id.startsWith("library-") && taken.has(item.id));
      const facing = friend?.seat ? { x: friend.seat.x - Math.sin(friend.seat.yaw) * 1.7, y: friend.seat.y, z: friend.seat.z - Math.cos(friend.seat.yaw) * 1.7 } : null;
      const away = ({ seat }: Interactable): number => Math.hypot(seat!.x - facing!.x, seat!.z - facing!.z) + Math.abs(seat!.y - facing!.y) * 4;
      const desk = facing
        ? free.reduce<Interactable | undefined>((best, item) => (best && away(best) <= away(item) ? best : item), undefined)
        : (free.find((item) => item.id.startsWith("library-long-1-c")) ?? free.find((item) => item.id.startsWith("library-long-")) ?? free[0]);
      arrive("library");
      if (!desk) return toast("Every desk is taken just now.", "warn");
      controller.teleport(desk.seat!.x, desk.seat!.y + 0.02, desk.seat!.z, desk.seat!.yaw);
      // Standing up again needs somewhere known to be clear.
      sitToStudy(desk);
      Object.assign(satFrom, builds.get("library")!.arrival);
      follow.snap(target(), cameraSolids);
    });
  }

  function visit(id: number): void {
    const friend = company.get(id);
    if (!friend) return;
    const { state, name } = friend;
    if (state.island === "home") return toast(`${name} is on their own island.`);
    goTo(state.island, () => {
      const now = company.get(id)?.state ?? state;
      const { arrival } = builds.get(state.island)!;
      const spot = standSpot(solids, now.seat?.spot ?? now.move, arrival);
      controller.teleport(spot.x, spot.y + 0.02, spot.z, spot === arrival ? arrival.yaw : Math.atan2(spot.x - now.move.x, spot.z - now.move.z) + 0.4);
      island = state.island;
      follow.snap(target(), cameraSolids);
      if (doc.pet.mode === "follow") companion?.bring({ x: spot.x, y: spot.y, z: spot.z }, settings.reducedMotion);
      store.set({ island });
    });
  }

  const intent: MoveIntent = { moveX: 0, moveY: 0, run: false, jumpPressed: false, jumpHeld: false, cameraYaw: 0 };
  const still: MoveIntent = { moveX: 0, moveY: 0, run: false, jumpPressed: false, jumpHeld: false, cameraYaw: 0 };
  const cameraOptions = { sensitivity: settings.sensitivity, invertY: settings.invertY, reducedMotion: settings.reducedMotion };

  const explore = (dt: number): void => {
    const state = input!.state;
    intent.moveX = state.moveX;
    intent.moveY = state.moveY;
    intent.run = state.run;
    intent.jumpHeld = state.jumpHeld;
    intent.jumpPressed = state.jumpPressed;
    intent.cameraYaw = follow.yaw;
    const jumped = intent.jumpPressed && controller.grounded;
    const told = store.get().scene;
    controller.update(dt, fading || told || store.get().desk ? still : intent, environment);
    const { motion, position } = controller;
    if (seated && !motion.sitting) standUp();
    if (controller.fell)
      fade(() => {
        controller.respawn(environment);
        follow.snap(target(), cameraSolids);
      });
    follow.update(dt, target(), state, cameraSolids, cameraOptions);
    builder?.blendOut(dt);
    deskView.update(dt, store.get().desk && !told ? seated : null, state, cameraOptions);
    theatre?.direct(dt, told, settings.reducedMotion);
    framing.update(dt, !!told || motion.speed > 0.3 || !motion.grounded || state.left.x !== 0 || state.right.x !== 0 || state.lock.x !== 0 || state.zoom !== 0);

    if (jumped) audio.play("jump");
    if (motion.landed > 5) audio.play("land");
    if (motion.gliding && !wasGliding) {
      audio.play("glide-open");
      complete("glide");
    }
    wasGliding = motion.gliding;
    if (controller.inColumn && !wasInColumn) audio.play("column");
    wasInColumn = controller.inColumn;
    if (controller.inWater && !wasInWater) audio.play("splash");
    wasInWater = controller.inWater;
    if (motion.grounded && motion.speed > 0.6 && !controller.inWater) {
      walked += motion.speed * dt;
      if (walked >= footfall(motion.speed)) {
        walked = 0;
        audio.play(stepSound(blockUnder(solids.grids, position)));
      }
    }

    if (controller.grounded) {
      const here = islandAt(position);
      if (here !== island) {
        island = here;
        if (here === "home") complete("cross-home");
        if (here === "library") complete("visit-library");
      }
      if (position.y > 5 && Math.hypot(position.x - 1, position.z + 23) < 9) complete("golden-tree");
    }

    const at = companion!.position;
    petSpot.x = at.x;
    petSpot.y = Math.abs(at.y - position.y) < 2 ? position.y : at.y;
    petSpot.z = at.z;
    let best = pickInteractable(vacant(), position, controller.yaw, current?.id ?? null);
    if (best?.id === "sylvie" && !theatre!.present) best = null;
    // Things with something to say come before friends, and friends before the pet.
    best ??= company.near(position);
    if (!best && companion!.present && Math.hypot(at.x - position.x, at.z - position.z) <= petSpot.radius && Math.abs(at.y - position.y) < 2) best = petSpot;
    if (motion.sitting || told || store.get().petCard) best = null;
    if (best === petSpot) petSpot.prompt = `Greet ${doc.pet.name}`;
    if (position.y < 1 && Math.hypot(position.x - FAR_LAMP.x, position.z - FAR_LAMP.z) < 4) complete("far-lamp");
    current = best;
    const prompt = store.get().prompt;
    if (!best) {
      if (prompt) store.set({ prompt: null });
    } else if (prompt?.id !== best.id || prompt.text !== best.prompt) store.set({ prompt: { id: best.id, text: best.prompt } });
    store.set({ island, gliding: motion.gliding });
  };

  /* ── Build Mode ── */
  const enterBuild = (): void => {
    const state = store.get();
    if (state.phase !== "ready" || state.mode === "build" || state.scene || !builder) return;
    if (island !== "home") return toast("Cross the west bridge to build on your island.");
    store.set({ mode: "build", prompt: null, gliding: false, petCard: false });
    current = null;
    unseat();
    avatar!.group.visible = true;
    builder.enter(controller.position);
    complete("open-build");
  };

  function exitBuild(draft?: "keep" | "discard"): boolean {
    if (store.get().mode !== "build" || !builder) return true;
    if (!builder.exit(draft)) return false;
    store.set({ mode: "explore" });
    // A scene that came due while building is told now.
    if (teller.scene()) {
      if (!atTree()) carry();
      publishScene();
    }
    void saver.flush();
    return true;
  }

  /* ── The frame ── */
  const focus: Vec3 = { x: 0, y: 0, z: 0 };
  const forward = new THREE.Vector3();
  let viewpoint: { from: Vec3; at: Vec3 } | null = null;
  const petFrame = { pet: doc.pet, person: controller.position, velocity: controller.velocity, gliding: false, sitting: false, reducedMotion: settings.reducedMotion, met: false };
  const ambience: AmbienceFrame = { night: 0, rain: 0, wind: 0.4, waterDistance: 99, gliding: false, indoors: false, dt: 0 };
  const UP: Vec3 = { x: 0, y: 1, z: 0 };
  const head: Vec3 = { x: 0, y: 0, z: 0 };
  let slow = 0;
  let fps = 60;

  /** Things that need checking a few times a second, not sixty. */
  const survey = (): void => {
    const { x, y, z } = controller.position;
    let nearest = 99;
    for (const water of environment.water) {
      if (water.kind !== "fall") continue;
      const dx = Math.max(water.x0 - x, 0, x - water.x1);
      const dz = Math.max(water.z0 - z, 0, z - water.z1);
      const dy = Math.max(water.bottom - y, 0, y - water.y);
      nearest = Math.min(nearest, Math.hypot(dx, dy, dz));
    }
    ambience.waterDistance = nearest;
    head.x = x;
    head.y = y + 2;
    head.z = z;
    ambience.indoors = raycastGrids(solids.grids, head, UP, 6) !== null;
    ambience.hush = serverProgress.chapter === 5 && serverProgress.startedAt !== null;
    // Walking away closes the pet's card.
    if (store.get().petCard && companion!.position.distanceTo(controller.position as THREE.Vector3) > 3.5) store.set({ petCard: false });
    props.cull(camera.position, PRESETS[governor.level].propDistance);
    const sky = env!.state();
    ambience.night = sky.sky === "night" ? 1 : sky.sky === "dusk" ? 0.6 : 0;
    ambience.rain = sky.weather === "rain" ? 1 : 0;
    ambience.wind = sky.weather === "petals" || sky.weather === "rain" ? 0.8 : 0.4;
    store.drift({ sky: sky.sky, weather: sky.weather, time: Math.round(sky.time * 1000) / 1000, fps: Math.round(fps) });
  };

  /** Actors, sky and the picture itself. */
  const draw = (dt: number): void => {
    const state = store.get();
    const { position, motion } = controller;
    avatar!.group.position.set(position.x, position.y, position.z);
    // With a panel open at the side, someone standing still turns to whoever is dressing them.
    const posing = state.mode === "explore" && (insets.right > 0 || insets.left > 0) && motion.speed < 0.1 && motion.grounded && !motion.sitting;
    if (dt > 0) facing += ((posing ? 1 : 0) - facing) * (1 - Math.exp(-dt * (posing ? 6 : 12)));
    const turn = Math.atan2(position.x - camera.position.x, position.z - camera.position.z) - controller.yaw;
    avatar!.group.rotation.y = controller.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * facing;
    if (dt > 0) avatar!.update(dt, motion);
    avatar!.group.visible = state.mode === "build" || !!theatre?.framing || (follow.avatarFade < 0.7 && deskView.blend < 0.55);
    if (dt > 0) {
      petFrame.pet = doc.pet;
      petFrame.gliding = motion.gliding;
      petFrame.sitting = motion.sitting;
      petFrame.reducedMotion = settings.reducedMotion;
      petFrame.met = doc.guide.includes("greet-pet");
      companion!.update(dt, petFrame);
      // Standing or sitting about, a follower is never left between the person and the lens.
      const resting = state.mode === "explore" && motion.speed < 0.4 && motion.grounded;
      if (resting && doc.pet.mode === "follow") clearTheView(companion!.position, position, camera.position, dt * 3);
      const told = state.scene;
      if (told?.line.by === "sylvie" && !theatre!.present) {
        theatre!.show(true);
        audio.play("appear");
      }
      theatre!.update(dt, position, told, serverProgress.chapter === 5 ? "sad" : told?.kind === "close" ? "glad" : "calm", settings.reducedMotion);
      if (easing) settleLight(dt);
      lanterns!.object.visible = worldMood.lanterns && sharedUniforms.uNight.value > 0.2;
      if (trail) {
        trailState.position = position;
        trailState.moving = motion.speed > 0.3;
        trailState.gliding = motion.gliding;
        trailState.reducedMotion = settings.reducedMotion;
        trail.actor.update(dt, trailState);
      }
    }

    if (viewpoint) {
      viewport.drop();
      camera.position.set(viewpoint.from.x, viewpoint.from.y, viewpoint.from.z);
      camera.lookAt(viewpoint.at.x, viewpoint.at.y, viewpoint.at.z);
      Object.assign(focus, viewpoint.at);
    } else if (state.mode === "build") {
      // Shadows follow what the builder is looking at.
      camera.getWorldDirection(forward);
      const reach = forward.y < -0.05 ? Math.min(60, Math.max(0, -camera.position.y / forward.y)) : 20;
      focus.x = camera.position.x + forward.x * reach;
      focus.y = camera.position.y + forward.y * reach;
      focus.z = camera.position.z + forward.z * reach;
    } else Object.assign(focus, position);
    company.update(dt, camera, settings.reducedMotion, Date.now(), !!store.get().desk);
    env!.update(dt, camera, focus);
    builder?.draw();
    columns.update(elapsed);
    uploader.step();
    hanging?.update(camera.position, position);
    renderer.render(scene, camera);
  };

  const tick = (dt: number): void => {
    elapsed += dt;
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= elapsed) timers.splice(i, 1)[0].run();
    if (toastLeft > 0 && (toastLeft -= dt) <= 0) store.set({ toast: null });
    if (store.get().mode === "build") {
      controller.update(dt, still, environment);
      // Building over someone moves them out, never traps them.
      const { x, y, z } = controller.position;
      if (!isClear(solids, x, y + 0.05, z, 0.28, 1.8)) controller.unstick(environment);
      framing.update(dt, true);
      builder!.update(dt, viewport.update(dt, framing.lift));
    } else {
      explore(dt);
      viewport.update(dt, framing.lift);
    }
    chunks.process(CHUNK_BUDGET_MS, builder?.cursor() ?? camera.position);
    if ((slow -= dt) <= 0) {
      slow = 0.25;
      survey();
    }
    ambience.gliding = controller.motion.gliding;
    ambience.dt = dt;
    audio.update(ambience);
    draw(dt);
    input!.endFrame();
    store.tick(performance.now());
  };

  /* ── The loop ── */
  let raf = 0;
  let single = 0;
  let last = 0;
  let running = false;
  let paused = false;
  let disposed = false;
  let dead = false;

  const stop = (): void => {
    running = false;
    cancelAnimationFrame(raf);
    cancelAnimationFrame(single);
    single = 0;
  };

  const fail = (error: unknown): void => {
    console.error(error);
    dead = true;
    stop();
    store.set({ phase: "error", error: "The world stopped unexpectedly. Your work is kept." });
    void saver.flush();
  };

  const frame = (time: number): void => {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    // Someone studying is looking at their book: half the frames are plenty, and the machine stays cool and quiet.
    const calm = !!study && !study.paused && !!store.get().desk && deskView.blend === 1;
    if (calm && last && time - last < 30) return;
    const real = last ? (time - last) / 1000 : 1 / 60;
    last = time;
    try {
      if (!calm && governor.frame(real) !== null) applyQuality();
      if (real > 0) fps += (1 / real - fps) * 0.05;
      tick(Math.min(0.05, Math.max(0, real)));
    } catch (error) {
      fail(error);
    }
  };

  const run = (): void => {
    if (running || paused || disposed || dead || store.get().phase !== "ready") return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(frame);
  };

  /** One picture while held still, after something visible changed. */
  const redraw = (): void => {
    if (running || single || disposed || dead || store.get().phase !== "ready") return;
    single = requestAnimationFrame(() => {
      single = 0;
      try {
        chunks.process(CHUNK_BUDGET_MS, camera.position);
        // A panel that holds the world still also moves the view aside, which has to finish.
        const moving = viewport.update(1 / 60, framing.lift);
        draw(0);
        if (chunks.pending || moving) redraw();
      } catch (error) {
        fail(error);
      }
    });
  };

  /* ── Size and quality ── */
  const resize = (): void => {
    const host = canvas.parentElement ?? canvas;
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PRESETS[governor.level].dpr));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    viewport.resize(width, height);
    builder?.refit();
    redraw();
  };

  function applyQuality(): void {
    env?.setQuality(PRESETS[governor.level].name);
    resize();
  }

  /* ── Events ── */
  const onKey = (press: KeyPress): boolean => {
    if (store.get().phase !== "ready") return false;
    if (store.get().mode === "build") return builder?.onKey(press) ?? false;
    if (press.code !== "KeyE" || press.command || press.repeat) return false;
    interact();
    return true;
  };

  const unlock = (): void => audio.unlock();

  const leaving = (): void => {
    writeOpenDraft();
    if (!saver.pending) return;
    saver.keep();
    // A second request while one is out would only conflict with it.
    if (saver.busy || saver.theirs) return;
    const body = JSON.stringify({ doc: snapshot(), revision: saver.revision });
    if (body.length < KEEPALIVE_LIMIT) void fetch("/api/world", { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => undefined);
  };
  const visibility = (): void => {
    if (document.hidden) {
      audio.suspend();
      void saver.flush();
    } else audio.resume();
  };
  const lost = (event: Event): void => {
    event.preventDefault();
    dead = true;
    stop();
    store.set({ phase: "lost" });
    void saver.flush();
  };

  let observer: ResizeObserver | null = null;
  let started: Promise<void> | null = null;

  const begin = async (): Promise<void> => {
    const stage = async (progress: number, progressLabel: string): Promise<boolean> => {
      store.set({ progress, progressLabel });
      await nextTask();
      return !disposed && !dead;
    };

    if (!(await stage(0.05, "Raising Dawnreach"))) return;
    // Home is asked for at once, so both rise while the first is awaited.
    const homeRising = islands.load("home");
    const first = await islands.load("dawnreach");
    const dawnreach = first.build;
    if (!(await stage(0.2, "Shaping your island"))) return;
    const second = await homeRising;
    if (disposed || dead) return;
    const homeBuild = second.build;
    const grid = homeBuild.grids[0];
    home = { grid, base: grid.data.slice() };
    // The session lays the saved work over the generated ground.
    builder = createBuilder({
      canvas,
      scene,
      viewport,
      camera,
      grid,
      base: home.base,
      scenery: homeBuild.props,
      doc,
      allowance: allowanceNow(),
      input: () => input?.state ?? null,
      options: cameraOptions,
      onFinished(blueprint) {
        if (blueprint === BLUEPRINTS[0].id) complete("starter-cottage");
      },
      onCells(changes) {
        for (const change of changes) {
          cell[0] = change.i;
          chunks.markCells(grid, cell);
          maps.cell(grid, change.i);
        }
        built();
      },
      onProps() {
        if (homeProps().some((prop) => prop.kind === "pet-bed")) complete("pet-bed");
        props.set("home", homeProps());
        maps.props(homeProps());
        refreshProps();
        built();
      },
      onDoc() {
        publishDesigns();
        changed();
      },
      onUi: publishEconomy,
      onRefuse: (reason) => toast(reason, "warn"),
      onWarn: (message) => toast(message, "warn"),
      play: (sound) => audio.play(sound),
      gesture: () => controller.gesture("place"),
    });
    if (!(await stage(0.3, "Growing the trees"))) return;
    addIsland(first);
    addIsland(second);
    // Saved work was laid over the ground after the meshes were made.
    if (second.meshes) {
      for (let i = 0; i < grid.data.length; i++) {
        if (grid.data[i] === home.base[i]) continue;
        cell[0] = i;
        chunks.markCells(grid, cell);
      }
    }
    publishEconomy();
    publishDesigns();
    const total = Math.max(1, chunks.pending);
    camera.position.set(0, 6, 12);
    while (chunks.pending) {
      chunks.process(24, camera.position);
      if (!(await stage(0.35 + 0.45 * (1 - chunks.pending / total), "Laying the stones"))) return;
    }

    if (!(await stage(0.82, "Waking the dragon"))) return;
    avatar = createAvatar(doc.avatar);
    scene.add(avatar.group);
    dress();
    companion = createCompanion(scene, { solids, build: (id) => builds.get(id), homeProps }, doc.pet);
    theatre = createStage(scene, camera);
    theatre.show(serverProgress.startedAt !== null, true);
    petals = createTreePetals(CROWN, settings.reducedMotion);
    lanterns = createSkyLanterns(settings.reducedMotion);
    smoke = createSmoke(settings.reducedMotion);
    scene.add(petals.points, lanterns.object, smoke.object);
    env = createEnvironment(scene, { quality: PRESETS[governor.level].name, water: dawnreach.water, reducedMotion: settings.reducedMotion });
    env.setSky(settings.sky);
    env.setWeather(settings.weather);
    env.setLamps(lamps);
    applyMood(true);
    environment.arrival = dawnreach.arrival;
    if (!(await stage(0.9, "Lighting the sky"))) return;
    arrive("dawnreach");
    observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement ?? canvas);
    resize();
    env.update(1 / 60, camera, controller.position);
    // Some drivers never report ready. Then the first frame compiles whatever is left.
    await Promise.race([renderer.compileAsync(scene, camera), new Promise((resolve) => setTimeout(resolve, COMPILE_LIMIT_MS))]);
    if (disposed || dead) return;
    // Nothing shows until the whole picture is in.
    canvas.style.opacity = "0";
    await warmUp(renderer, scene, camera, async () => {
      // A frame for the driver to catch up, or a moment if the tab is in the background and draws none.
      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
        setTimeout(resolve, 50);
      });
      return !disposed && !dead;
    });
    if (disposed || dead) return;
    canvas.style.opacity = "1";

    input = createInput(canvas, { onKey, onClick(click) {
      if (store.get().mode === "build" && click.button === "right") builder?.back();
    } });
    store.set({ phase: "ready", progress: 1, progressLabel: "Ready", island: "dawnreach" });
    if (paused) input.setPaused(true);
    if (homeProps().some((prop) => prop.kind === "pet-bed")) complete("pet-bed");
    if (serverProgress.startedAt === null) arrival(true);
    else introduce(true);
    draw(0);
    run();

    for (const id of LOWER) {
      // A breath between them, for when they have to be made on this thread.
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (disposed || dead) return;
      // Its stairs stay closed if it cannot be made. Travelling there asks again.
      await loadLower(id).catch((error: unknown) => console.error(error));
    }
  };

  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
  window.addEventListener("pagehide", leaving);
  document.addEventListener("visibilitychange", visibility);
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";

  return {
    getState: store.get,
    subscribe: store.subscribe,
    start() {
      return (started ??= begin().catch((error: unknown) => {
        if (!disposed) fail(error);
      }));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      writeOpenDraft();
      if (saver.pending) void saver.flush();
      saver.dispose();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("pagehide", leaving);
      document.removeEventListener("visibilitychange", visibility);
      observer?.disconnect();
      input?.dispose();
      builder?.dispose();
      avatar?.dispose();
      companion?.dispose();
      trail?.actor.dispose();
      theatre?.dispose();
      petals?.dispose();
      // Other pictures made with these materials, such as thumbnails, are lit as usual.
      lit.fill(1);
      crown.set(1, 0, 0, 0);
      drain.value = 0;
      lanterns?.dispose();
      smoke?.dispose();
      hanging?.dispose();
      company.dispose();
      env?.dispose();
      columns.dispose();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) for (const material of [object.material].flat()) materials.add(material);
      });
      chunks.dispose();
      islands.dispose();
      maps.dispose();
      props.dispose();
      for (const material of materials) material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      audio.dispose();
      timers.length = 0;
      store.clear();
    },
    setPaused(next) {
      if (next === paused || disposed) return;
      paused = next;
      input?.setPaused(next);
      store.set({ paused: next });
      if (next) {
        stop();
        void saver.flush();
        redraw();
      } else run();
    },
    interact,
    closeDialog() {
      store.set({ dialog: null });
    },
    travel,
    takePhoto,
    async lightCandle() {
      const result = await act(lightCandle);
      if (result.ok) audio.play("lamp");
      return result;
    },
    tellPet,
    closePetCard: () => store.set({ petCard: false }),
    setWear(slot, item) {
      if (item && !isOwned(serverProgress.owned, item)) return toast(UNOWNED, "warn");
      doc = { ...doc, wear: { ...doc.wear, [slot]: item } };
      dress();
      store.set({ wear: doc.wear });
      changed();
      redraw();
    },
    setPetWear(item, on) {
      if (on && !isOwned(serverProgress.owned, item)) return toast(UNOWNED, "warn");
      const rest = doc.pet.wear.filter((thing) => thing !== item);
      setPet({ wear: on ? [...rest, item] : rest });
      companion?.setWear(doc.pet.wear);
    },
    setPromise(text) {
      doc = { ...doc, promise: text.replace(/[<>\p{Cc}]/gu, "").trim().slice(0, PROMISE_LIMIT).trim() };
      store.set({ promise: doc.promise });
      publishStory();
      changed();
    },
    setLetter(text) {
      doc = { ...doc, letter: text.replace(/(?!\n)[<>\p{Cc}]/gu, "").trim().slice(0, LETTER_LIMIT).trim() };
      store.set({ letter: doc.letter });
      publishStory();
      changed();
    },
    beginStory() {
      if (store.get().phase !== "ready" || store.get().mode === "build" || teller.scene()) return;
      arrival();
    },
    advanceScene(reply) {
      teller.advance(reply);
      publishScene();
      const line = store.get().scene?.line;
      if (line && line.by !== "sylvie") audio.play("page");
    },
    skipScene() {
      skipping = true;
      teller.skip();
      skipping = false;
      publishScene();
    },
    clearPanelRequest: () => store.set({ panelRequest: null }),
    standUp,
    takeDesk,
    setStudy(next) {
      study = next;
    },
    setCompany(friends) {
      const before = new Set(company.list.map(({ id }) => id));
      company.set(friends);
      // The first list is who was here already. After that, someone new is worth a word.
      const came = met ? friends.find(({ id }) => !before.has(id)) : undefined;
      if (friends.length) met = true;
      if (came && !store.get().desk) toast(`${came.name} came to Sylf World.`);
      publishFriends();
      redraw();
    },
    moveCompanion: (id, move) => company.move(id, move),
    waveCompanion(id) {
      const friend = company.get(id);
      if (!friend) return;
      company.wave(id);
      toast(`${friend.name} waved.`);
    },
    wave,
    visit,
    presence(): CompanyState | null {
      if (disposed || store.get().phase !== "ready") return null;
      const { position, motion } = controller;
      return {
        island,
        move: { x: position.x, y: position.y, z: position.z, yaw: controller.yaw, speed: motion.speed, vy: motion.vy, grounded: motion.grounded, gliding: motion.gliding },
        seat: seated && seatId ? { id: seatId, spot: seated } : null,
        look: doc.avatar,
        wear: doc.wear,
        study: seated && store.get().desk ? study : null,
      };
    },
    async buy(sku, quantity) {
      const result = await act(() => buy(sku, quantity));
      if (result.ok) {
        audio.play("buy");
        if (itemOf(sku)?.group === "materials") complete("buy-material");
      }
      return result;
    },
    async finishChapter() {
      const chapter = serverProgress.chapter;
      const result = await act(() => finishChapter(chapter), "saved");
      if (!result.ok) return result;
      audio.play("chapter");
      tell(closeScript(chapter), () => memory.tell(`close:${chapter}`));
      // The change is played with the camera on the tree, once the fade there is over.
      theatre?.reveal();
      after(0.9, () => applyMood());
      if (serverProgress.chapter <= 7) {
        if (serverProgress.levelMet) tellOpen(serverProgress.chapter);
        else tell(waitScript(serverProgress.chapter));
      }
      return result;
    },
    async finishQuest(id) {
      const result = await act(() => finishQuest(id), "saved");
      if (result.ok) {
        audio.play("chapter");
        introduce();
      }
      return result;
    },
    async takeJob(id) {
      const result = await act(() => takeJob(id));
      if (result.ok) complete("take-job");
      return result;
    },
    async finishJob() {
      const job = serverProgress.job?.id;
      if (!job) return failed("no-job", "There is no job under way.");
      const result = await act(() => finishJob(job), "saved");
      if (result.ok) {
        audio.play("chapter");
        introduce();
      }
      return result;
    },
    async leaveJob() {
      const job = serverProgress.job?.id;
      return job ? act(() => leaveJob(job)) : failed("no-job", "There is no job under way.");
    },
    unstick() {
      if (store.get().phase !== "ready") return;
      controller.unstick(environment);
      unseat();
      follow.snap(target(), cameraSolids);
      redraw();
    },
    setSettings(patch) {
      settings = { ...settings, ...patch };
      cameraOptions.sensitivity = settings.sensitivity;
      cameraOptions.invertY = settings.invertY;
      cameraOptions.reducedMotion = settings.reducedMotion;
      environment.reducedMotion = settings.reducedMotion;
      env?.setSky(settings.sky);
      env?.setWeather(settings.weather);
      audio.setVolume(settings.volume, settings.muted);
      store.set({ settings });
      if (patch.quality) {
        governor.choose(patch.quality);
        applyQuality();
      } else redraw();
    },
    setAvatar(look: AvatarLook) {
      const next = parseLook(look);
      doc = { ...doc, avatar: next };
      avatar?.setLook(next);
      store.set({ avatar: next });
      changed();
      redraw();
    },
    rename({ island: islandName, pet: petName }) {
      const clean = (value: string | undefined, max: number, old: string): string => value?.replace(/[<>\p{Cc}]/gu, "").trim().slice(0, max).trim() || old;
      doc = { ...doc, name: clean(islandName, DOC_LIMITS.islandName, doc.name), pet: { ...doc.pet, name: clean(petName, DOC_LIMITS.dragonName, doc.pet.name) } };
      store.set({ name: doc.name, pet: doc.pet });
      publishStory();
      changed();
    },
    enterBuild,
    exitBuild,
    setBuild(patch) {
      const { blueprint, prop } = patch;
      const wanted = [
        blueprint && BLUEPRINTS.some((entry) => entry.id === blueprint) ? `design:${blueprint}` : null,
        prop ? `prop:${prop}` : null,
        setOf(patch.block),
        setOf(patch.terrainBlock),
        patch.mirror || patch.placingMirror ? "tool:mirror" : null,
        patch.roller ? "tool:roller" : null,
      ];
      if (wanted.some((sku) => sku && !isOwned(serverProgress.owned, sku))) return toast(UNOWNED, "warn");
      builder?.setBuild(patch);
      redraw();
    },
    undo() {
      builder?.session.undo();
      redraw();
    },
    redo() {
      builder?.session.redo();
      redraw();
    },
    buildOp(op) {
      if (op === "resume-draft" || op === "drop-draft") settleStored(op === "resume-draft");
      else builder?.op(op);
      redraw();
    },
    saveBlueprint: (name) => builder?.session.saveBlueprint(name) ?? false,
    deleteBlueprint(id) {
      builder?.session.deleteBlueprint(id);
    },
    anchor: (what) => (what !== "pet" ? (builder?.anchor(what) ?? null) : companion?.present ? viewport.project(companion.box()) : null),
    setInsets(next) {
      insets = next;
      viewport.setInsets(next);
      builder?.refit();
      redraw();
    },
    saveNow: () => saver.flush(),
    async resolveConflict(choice) {
      if (!saver.theirs) return;
      if (choice === "mine") return saver.keepMine();
      const fresh = await loadWorld();
      if (disposed) return;
      if (fresh.status !== "loaded") return toast("Sylf could not be reached. Both copies are still here.", "warn");
      if (store.get().mode === "build") exitBuild("discard");
      serverAllowance = fresh.load.allowance;
      serverEchoes = fresh.load.doc?.echoes ?? [];
      serverProgress = fresh.load.progress;
      lastSaved = fresh.load.doc;
      clearBackup(userKey);
      saver.reset(fresh.load.revision);
      adopt(fresh.load.doc ?? blank());
      applyMood();
      redraw();
    },
    mapOf: (island) => (disposed ? null : maps.of(island)),
    whereabouts() {
      if (disposed || store.get().phase !== "ready") return null;
      where.x = controller.position.x;
      where.z = controller.position.z;
      where.yaw = controller.yaw;
      petAt.x = companion!.position.x;
      petAt.z = companion!.position.z;
      where.pet = companion!.known ? petAt : null;
      where.petIsland = companion!.island(doc.pet, island);
      return where;
    },
    look(from, at) {
      viewpoint = { from, at };
      redraw();
    },
  };
}
