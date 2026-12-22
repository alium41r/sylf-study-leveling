/** The undo journal of Build Mode, and the only code that writes to the live island. */
import type { BlueprintProject, CellChange, PlacedProp, VoxelGrid } from "../contracts";

export interface BuildState {
  grid: VoxelGrid;
  /** Every object standing on the island, the generated ones included. */
  props: Map<string, PlacedProp>;
  /** Ids of generated objects that have been taken away. */
  cleared: Set<string>;
  projects: BlueprintProject[];
}

/** A move is a removal and an addition under the same id. */
export interface BuildEdit {
  cells?: readonly CellChange[];
  add?: readonly PlacedProp[];
  remove?: readonly PlacedProp[];
  clear?: readonly string[];
  projects?: BlueprintProject[];
}

/** What actually changed in the state, whichever way it was replayed. */
export interface Applied {
  cells: CellChange[];
  added: PlacedProp[];
  removed: PlacedProp[];
  projects: boolean;
}

interface Entry {
  label: string;
  at: Int32Array;
  from: Uint8Array;
  to: Uint8Array;
  added: PlacedProp[];
  removed: PlacedProp[];
  cleared: string[];
  before: BlueprintProject[];
  after: BlueprintProject[];
}

/** A stroke being collected. Repeated writes to one cell or object fold into one. */
interface Stroke {
  label: string;
  cells: Map<number, { from: number; to: number }>;
  added: Map<string, PlacedProp>;
  removed: Map<string, PlacedProp>;
  cleared: Set<string>;
  before: BlueprintProject[];
}

const JOURNAL_LIMITS = { entries: 200, changes: 4_000_000 } as const;

export function createJournal(state: BuildState, notify: (applied: Applied) => void = () => {}, limits: { entries: number; changes: number } = JOURNAL_LIMITS) {
  const entries: Entry[] = [];
  let position = 0;
  let size = 0;
  let mark: number | null = null;
  let open: Stroke | null = null;

  const newStroke = (label: string): Stroke => ({ label, cells: new Map(), added: new Map(), removed: new Map(), cleared: new Set(), before: state.projects });

  function record(edit: BuildEdit): void {
    const stroke = open;
    if (!stroke) throw new Error("No stroke is open");
    const applied: Applied = { cells: [], added: [], removed: [], projects: false };
    const { data } = state.grid;
    for (const change of edit.cells ?? []) {
      const from = data[change.i];
      if (from === change.to) continue;
      data[change.i] = change.to;
      applied.cells.push({ i: change.i, from, to: change.to });
      const known = stroke.cells.get(change.i);
      if (known) known.to = change.to;
      else stroke.cells.set(change.i, { from, to: change.to });
    }
    for (const prop of edit.remove ?? []) {
      const standing = state.props.get(prop.id);
      if (!standing) continue;
      state.props.delete(prop.id);
      applied.removed.push(standing);
      if (!stroke.added.delete(standing.id)) stroke.removed.set(standing.id, standing);
    }
    for (const prop of edit.add ?? []) {
      state.props.set(prop.id, prop);
      applied.added.push(prop);
      stroke.added.set(prop.id, prop);
    }
    for (const id of edit.clear ?? []) {
      if (state.cleared.has(id)) continue;
      state.cleared.add(id);
      stroke.cleared.add(id);
    }
    if (edit.projects) {
      state.projects = edit.projects;
      applied.projects = true;
    }
    notify(applied);
  }

  function replay(entry: Entry, forward: boolean): Applied {
    const values = forward ? entry.to : entry.from;
    const { data } = state.grid;
    const applied: Applied = { cells: [], added: [], removed: [], projects: entry.before !== entry.after };
    for (let n = 0; n < entry.at.length; n++) {
      const i = entry.at[n];
      applied.cells.push({ i, from: data[i], to: values[n] });
      data[i] = values[n];
    }
    for (const prop of forward ? entry.removed : entry.added) {
      state.props.delete(prop.id);
      applied.removed.push(prop);
    }
    for (const prop of forward ? entry.added : entry.removed) {
      state.props.set(prop.id, prop);
      applied.added.push(prop);
    }
    for (const id of entry.cleared) {
      if (forward) state.cleared.add(id);
      else state.cleared.delete(id);
    }
    if (entry.before !== entry.after) state.projects = forward ? entry.after : entry.before;
    notify(applied);
    return applied;
  }

  /** Turns a stroke into an entry, or null when it ended where it began. */
  function seal(stroke: Stroke): Entry | null {
    let count = 0;
    for (const change of stroke.cells.values()) if (change.from !== change.to) count++;
    if (!count && !stroke.added.size && !stroke.removed.size && !stroke.cleared.size && stroke.before === state.projects) return null;
    const at = new Int32Array(count);
    const from = new Uint8Array(count);
    const to = new Uint8Array(count);
    let n = 0;
    for (const [i, change] of stroke.cells) {
      if (change.from === change.to) continue;
      at[n] = i;
      from[n] = change.from;
      to[n++] = change.to;
    }
    return { label: stroke.label, at, from, to, added: [...stroke.added.values()], removed: [...stroke.removed.values()], cleared: [...stroke.cleared], before: stroke.before, after: state.projects };
  }

  function push(entry: Entry): void {
    for (const dropped of entries.splice(position)) size -= dropped.at.length;
    entries.push(entry);
    position++;
    size += entry.at.length;
    // A draft has to stay rewindable, so only what came before it is ever forgotten.
    while (entries.length > 1 && (entries.length > limits.entries || size > limits.changes) && mark !== 0) {
      size -= (entries.shift() as Entry).at.length;
      position--;
      if (mark !== null) mark--;
    }
  }

  function begin(label: string): void {
    if (open) commit();
    open = newStroke(label);
  }

  function commit(): boolean {
    if (!open) return false;
    const entry = seal(open);
    open = null;
    if (entry) push(entry);
    return !!entry;
  }

  /** Puts an open stroke back as if it never happened. */
  function abort(): void {
    if (!open) return;
    const entry = seal(open);
    open = null;
    if (entry) replay(entry, false);
  }

  const floor = (): number => mark ?? 0;

  function undo(): Applied | null {
    commit();
    if (position <= floor()) return null;
    return replay(entries[--position], false);
  }

  function redo(): Applied | null {
    commit();
    if (position >= entries.length) return null;
    return replay(entries[position++], true);
  }

  function startDraft(): void {
    commit();
    if (mark !== null) return;
    for (const dropped of entries.splice(position)) size -= dropped.at.length;
    mark = position;
  }

  /** The draft becomes a single entry, so undoing it never lands on a half paid state in between. */
  function keepDraft(): void {
    commit();
    if (mark === null) return;
    const drafted = entries.slice(mark, position);
    for (const dropped of entries.splice(mark)) size -= dropped.at.length;
    position = mark;
    mark = null;
    if (!drafted.length) return;
    const stroke = newStroke("Draft");
    stroke.before = drafted[0].before;
    for (const entry of drafted) {
      for (let n = 0; n < entry.at.length; n++) {
        const known = stroke.cells.get(entry.at[n]);
        if (known) known.to = entry.to[n];
        else stroke.cells.set(entry.at[n], { from: entry.from[n], to: entry.to[n] });
      }
      for (const prop of entry.removed) if (!stroke.added.delete(prop.id)) stroke.removed.set(prop.id, prop);
      for (const prop of entry.added) stroke.added.set(prop.id, prop);
      for (const id of entry.cleared) stroke.cleared.add(id);
    }
    const merged = seal(stroke);
    if (merged) push(merged);
  }

  function discardDraft(): void {
    commit();
    if (mark === null) return;
    while (position > mark) replay(entries[--position], false);
    for (const dropped of entries.splice(mark)) size -= dropped.at.length;
    mark = null;
  }

  /** How many cells and objects the draft has touched so far. */
  function draftSize(): number {
    if (mark === null) return 0;
    let count = 0;
    for (let n = mark; n < position; n++) {
      const entry = entries[n];
      count += entry.at.length + entry.added.length + entry.removed.length + (entry.before !== entry.after ? 1 : 0);
    }
    return count;
  }

  return {
    begin,
    record,
    commit,
    abort,
    undo,
    redo,
    startDraft,
    keepDraft,
    discardDraft,
    draftSize,
    canUndo: (): boolean => position > floor(),
    canRedo: (): boolean => position < entries.length,
    drafting: (): boolean => mark !== null,
  };
}

export type Journal = ReturnType<typeof createJournal>;
