/**
 * How cells are saved: runs of (skip, length, block) as varints, in base64.
 * `skip` counts the cells since the previous run ended. Saved text comes from outside, so reading is strict.
 */
import { isBlock } from "../blocks";
import { HOME } from "../contracts";

/** The most cells any saved box can hold. */
const MOST_CELLS = HOME.nx * HOME.ny * HOME.nz;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function toBase64(bytes: number[]): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.slice(i, i + 0x8000));
  return btoa(binary);
}

function pushVarint(bytes: number[], value: number): void {
  while (value >= 128) {
    bytes.push((value & 127) | 128);
    value >>>= 7;
  }
  bytes.push(value);
}

function encode(data: Uint8Array, base: Uint8Array | null): string {
  const bytes: number[] = [];
  let end = 0;
  for (let i = 0; i < data.length; ) {
    const block = data[i];
    if (block === (base ? base[i] : 0)) {
      i++;
      continue;
    }
    let next = i + 1;
    while (next < data.length && data[next] === block && block !== (base ? base[next] : 0)) next++;
    pushVarint(bytes, i - end);
    pushVarint(bytes, next - i);
    pushVarint(bytes, block);
    end = i = next;
  }
  return toBase64(bytes);
}

/** The cells of `data` that differ from `base`. */
export function encodeDiff(base: Uint8Array, data: Uint8Array): string {
  if (base.length !== data.length) throw new Error("Cannot compare grids of different sizes");
  return encode(data, base);
}

/** Calls `visit` for each saved run. Throws on anything malformed, or a run reaching past `length` cells. */
export function forEachRun(edits: string, visit: (start: number, length: number, block: number) => void, length: number = MOST_CELLS): void {
  if (edits.length % 4 !== 0 || !BASE64.test(edits)) throw new Error("Saved cells are not base64");
  const binary = atob(edits);
  let at = 0;
  const read = (): number => {
    let value = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      if (at >= binary.length) throw new Error("Saved cells end part way through");
      const byte = binary.charCodeAt(at++);
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    throw new Error("Saved cells hold a number that is too long");
  };
  let end = 0;
  while (at < binary.length) {
    const start = end + read();
    const run = read();
    const block = read();
    if (run < 1 || start + run > length) throw new Error("Saved cells reach past the end");
    if (!isBlock(block)) throw new Error(`Saved cells use unknown block ${block}`);
    visit(start, run, block);
    end = start + run;
  }
}

export function applyDiff(base: Uint8Array, edits: string): Uint8Array {
  const out = base.slice();
  forEachRun(edits, (start, length, block) => out.fill(block, start, start + length), out.length);
  return out;
}

/** A whole box of cells on its own: everything that is not air. */
export function encodeCells(data: Uint8Array): string {
  return encode(data, null);
}

export function decodeCells(text: string, length: number): Uint8Array {
  if (!Number.isInteger(length) || length < 0 || length > MOST_CELLS) throw new Error("Saved cells have an impossible size");
  return applyDiff(new Uint8Array(length), text);
}
