"use client";

import { memo, useEffect, useState } from "react";
import { costOfCells } from "@/lib/world/economy";
import { BLUEPRINTS, getBlueprint } from "@/lib/world/gen/blueprints";
import { propModel } from "@/lib/world/props";
import { WEARABLES } from "@/lib/world/market/catalog";
import { AIR, B } from "@/lib/world/blocks";
import type { PropKind } from "@/lib/world/contracts";
import type { Cells } from "@/lib/world/ui/thumbs";
import { createGrid, fillBox } from "@/lib/world/voxel/grid";
import { Thumb } from "./build/Thumb";
import { BlockSetArt, ThemeArt } from "./previews";

/*
 * The pictures: voxel models where the thing is made of blocks, the avatar's own clothes where it is worn, and small
 * pixel drawings for what has no model. Their colours are the things' own, so they do not follow the theme.
 */

const INK: Record<string, string> = {
  k: "#3a3040", w: "#f6f1e4", c: "#e9dfc4", r: "#c4483a", o: "#e19f45", y: "#efb23f", g: "#5d8a5c", l: "#93b04a",
  u: "#4a6fb0", n: "#2b3068", p: "#8b769f", b: "#9a6a42", d: "#624334", s: "#8d8a92", t: "#6fd8ff", i: "#1c2048", h: "#ead7c4", q: "#d99a4a", f: "#23203c", v: "#8a6fae",
};

const PIXELS: Record<string, readonly string[]> = {
  "lost-mitten": ["..rrrr....", ".rrrrrr...", ".rrrrrr...", ".rrrrrr.rr", ".rrrrrrrrr", ".rrrrrrrr.", ".rrrrrrr..", "..wwwww...", "..wcwcw...", "..wwwww..."],
  "round-cat": [".k......k.", ".kk....kk.", ".kkkkkkkk.", "kkykkkkykk", "kkkkrrkkkk", "kwkkkkkkwk", "kkkkkkkkkk", "kkkkkkkkkk", ".kkkkkkkk.", "..kk..kk.."],
  "late-seeds": [".....ll...", ".ll.lll...", ".lllgl....", "..llg.....", "....g.....", "bbbbbbbbbb", ".dbbbbbbd.", ".dbbbbbbd.", "..dbbbbd..", "..dddddd.."],
  "stopped-clock": ["...dddd...", "..dbbbbd..", ".dbwwwwbd.", "dbwwkwwwbd", "dbwwkwwwbd", "dbwwkkkwbd", "dbwwwwwwbd", ".dbwwwwbd.", "..dbbbbd..", ".dd....dd."],
  lamplighter: ["....kk....", "...k..k...", "..dddddd..", "..dyyyyd..", "..dywwyd..", "..dywwyd..", "..dyyyyd..", "..dddddd..", "....dd....", "...dddd..."],
  "library-assistant": ["..........", ".rrrrrrr..", ".rwwwwwr..", ".rrrrrrr..", "..uuuuuuu.", "..uwwwwwu.", "..uuuuuuu.", "ggggggg...", "gwwwwwg...", "ggggggg..."],
  gardener: ["..........", "...r..y...", "..rorywy..", "...r..y...", "..lg..gl..", "...lggl...", "....gg....", ".bbbbbbbb.", ".bddddddb.", "..bbbbbb.."],
  "ferry-keeper": ["....w.....", "....ww....", "....www...", "....wwww..", "....d.....", "bbbbbbbbbb", ".bddddddb.", "..bbbbbb..", "uutuutuutu", "tuutuutuut"],
  archivist: ["..wwwwww..", "..wkkkww..", "..wwwwww..", ".cwkkkkwc.", ".cwwwwwwc.", "rrrrrrrrrr", ".cwkkkwwc.", ".cwwwwwwc.", "cccccccccc", "..........."],
  "wear:crown-flower": ["..........", "..........", ".r...y..r.", "rrr.yyyrrr", ".r...y..r.", ".lgglgglg.", "..llllll..", "..........", "..........", ".........."],
  "wear:hat-explorer": ["..........", "...bbbb...", "..bbbbbb..", "..bbbbbb..", "..dddddd..", ".bbbbbbbb.", "bbbbbbbbbb", ".bb....bb.", "..........", ".........."],
  "wear:cap-scholar": ["..........", "....nn....", "..nnnnnn..", "nnnnnnnnnn", "..nnnnnny.", "...nnnn.y.", "...nnnn.y.", ".......yyy", ".......y.y", ".........."],
  "wear:headphones": ["..........", "...kkkk...", ".kk....kk.", ".k......k.", "kk......kk", "rr......rr", "rrr....rrr", "rrr....rrr", ".r......r.", ".........."],
  "wear:scarf-star": ["..........", "..nnnnnn..", ".nnynnnnn.", ".nnnnnynn.", "..nnnnnn..", "......nn..", "......ny..", "......nn..", "......yn..", "......n.n."],
  "wear:pack-books": ["..........", "..rrrrrr..", "..rwwwwr..", ".uuuuuuuu.", ".uwwwwwwu.", "gggggggggg", "gwwwwwwwwg", "....bb....", "....bb....", ".........."],
  "wear:wings-paper": ["..........", "w........w", "ww......ww", "wcw....wcw", "wccw..wccw", "wcccwwcccw", ".wcccccw..", ".wcc..ccw.", "..ww..ww..", ".........."],
  "wear:glider-sakura": ["..........", "....pp....", "..pprrpp..", ".prrrwrrp.", "prrwrrrrrp", "rr..dd..rr", "....dd....", "...d..d...", "..........", ".........."],
  "wear:glider-paper": ["..........", ".........w", "......wwww", "...wwwwwc.", "wwwwwwcc..", "..wwccc...", "....cc....", "....c.....", "..........", ".........."],
  "wear:glider-dusk": ["..........", "....yy....", "..yynnyy..", ".ynnnnnny.", "ynnnppnnny", "nn..dd..nn", "....dd....", "...d..d...", "..........", ".........."],
  "wear:trail-petals": [".rr.......", ".rrr......", "..rr...pp.", ".......ppp", "....rr..p.", "....rrr...", ".pp.......", ".ppp...rr.", "..p....rrr", ".........."],
  "wear:trail-stars": ["..y.......", ".yyy......", "..y....w..", "......www.", ".......w..", "...y......", "..yyy...y.", "...y...yyy", "........y.", ".........."],
  "tool:mirror": ["..bbbbbb..", ".bttttttb.", ".btwttttb.", ".bwtttttb.", ".bttttwtb.", ".btttwttb.", ".bttttttb.", "..bbbbbb..", "....bb....", "...bbbb..."],
  "tool:roller": ["..........", ".oooooooo.", ".oooooooos", ".oooooooos", ".........s", "....ssssss", "....s.....", "....d.....", "....d.....", "....d....."],
  "good:candle": ["....o.....", "....oo....", "...ooo....", "...oyoo...", "..ooyyoo..", "..oywwyo..", "..oywwyo..", "...oyyo...", "....kk....", "...cccc...", "...cwcc...", "...cccc...", ".bbbbbbbb.", "..bbbbbb.."],
  "good:streak-shield": ["..........", ".uuuuuuuu.", ".uttttttu.", ".utwwtttu.", ".utwttttu.", ".uttttttu.", "..uttttu..", "...uttu...", "....uu....", ".........."],
  "good:warm-tea": ["...s..s...", "....s..s..", "...s..s...", "..........", ".wwwwwww..", ".wooooowww", ".wwwwwww.w", ".wwwwwwwww", "..wwwww...", "ssssssssss"],
  "good:day-off": ["..k....k..", ".rrrrrrrr.", ".rrrrrrrr.", ".wwwwwwww.", ".wwwwwwgw.", ".wwwwwggw.", ".wgwwggww.", ".wggggwww.", ".wwggwwww.", ".wwwwwwww."],
  "good:camera": ["..........", "...kkk....", ".kkkkkkkk.", ".kssssssk.", ".ksskkssy.", ".kskttksk.", ".kskttksk.", ".ksskkssk.", ".kkkkkkkk.", ".........."],
  "good:sounds": ["..........", "....ooooo.", "....oyyyo.", "....o...o.", "....o...o.", "....o...o.", ".oooo.ooo.", "ooyooooyo.", ".oo...oo..", ".........."],
  "good:desk-pet": ["..........", "......w...", ".....www..", "..........", "..gg......", ".gggg.gg..", "gkgggggggg", "ggggggggll", ".gg..gg...", "bbbbbbbbbb"],
  "pet:scarf-pet": ["..........", "..gggggg..", ".gg....gg.", ".g......g.", ".gg....gg.", "..gggggg..", "......gg..", "......gc..", "......gg..", "......c.c."],
  "pet:bell": ["....kk....", "...k..k...", "....yy....", "...yyyy...", "..ywyyyy..", "..ywyyyy..", "..yyyyyy..", ".yyyyyyyy.", ".oooooooo.", "....kk...."],
  "pet:ribbon-pet": ["..........", ".rr....rr.", ".rrr..rrr.", ".rrrrrrrr.", ".rrrddrrr.", ".rr.dd.rr.", "....rr....", "...r..r...", "..rr..rr..", ".........."],
  study: ["..........", ".rrrrrrr..", ".rwwwwwr..", ".rwkkkwr..", ".rwwwwwryy", ".rwkkkwyww", ".rwwwwwywk", ".rrrrrrywk", ".cccccc.yy", ".........."],
  "page-1": ["..........................", "............kk............", "...........k..k...........", "..........dddddd..........", "..........dyyyyd..........", "..........dywwyd..........", "..........dywwyd..........", "..........dyyyyd..........", "..........dddddd..........", "............dd............", "......g.....dd......g.....", ".gggggggggggggggggggggggg."],
  "page-2": ["..........................", ".............rr...........", "...........rrrrrr.........", ".........rrrrrrrrrr.......", ".......rrrrrrrrrrrrrr.....", "........cccccccccccc......", "..gg....cyyccbbccyyc......", ".gggg...cyyccbbccyyc......", ".gggg...ccccbbbbcccc......", "..dd....ccccbbbbcccc......", "..dd....ccccbbbbcccc......", ".gggggggggggggggggggggggg."],
  "page-3": ["..........................", "..........................", ".....yyyy.................", "....y....y................", "....y....y................", "....y....yyyyyyyyyyyy.....", "....y....y......y..y......", ".....yyyy.......y..y......", "..........................", ".....rrrrrrrrrrrrrrrr.....", ".....rwwwwwwwwwwwwwwr.....", ".....rrrrrrrrrrrrrrrr....."],
  "page-4": ["....................y.....", "..........................", ".....kk...................", "....dddd..........w.......", "....dyyd..................", "....dyyd.......ww.........", "....dddd..................", ".ggggggggg................", "..bbbbbbb.........gggggg..", "...ddddd...........bbbb...", ".....d..............dd....", ".........................."],
  "page-5": ["..........................", ".......s...s..............", "........s..s.....s........", ".....s...sss....s.........", "......ss..dd..ss..........", "........ssddss............", "...........dd.....s.......", "........s..ddd..ss........", ".........ssddss...........", "...........dd.............", "..........dddd............", ".gsgggsggddddddggsgggsggg."],
  "page-6": ["........yyyyyyyy..........", "......yy...ww...yy........", "........yyyyyyyy..........", "...........hh.............", ".........hqffqh...........", ".......hqffffffqh.........", "......hqftfffftfqh........", "......hqtwtfftwtqh........", "......hqqqqqqqqqqh........", ".......vhhhyyhhhv.........", "......vvhhhffhhhvv........", ".........hhffhh..........."],
  "page-7": ["..........................", "..........................", "..........................", ".....cccccccc.cccccccc....", "....cwwwwwwwcrcwwwwwwwc...", "....cwkkkkwwcrcwkkkkwwc...", "....cwwwwwwwcrcwwwwwwwc...", "....cwkkkwwwcrcwwwwwwwc...", "....cwwwwwwwcrcwwwwwwwc...", "....cccccccccrccccccccc...", ".....dddddddddddddddd.....", ".........................."],
  sylph: ["...yyyy...", ".yywwwwyy.", ".ywyyyyoy.", "ywyywwyyoy", "ywywyyyyoy", "ywyywwyyoy", "ywyyyywyoy", ".ywywwyoy.", ".yyooooyy.", "...yyyy..."],
  "sylvie": ["....yyyyyyyy....", "..yy...ww...yy..", "....yyyyyyyy....", ".......hh.......", "......hqqh......", ".....hqffqh.....", "....hqffffqh....", "...hqffffffqh...", "..hqftfffftfqh..", "..hqtwtfftwtqh..", "..hqftfffftfqh..", "..hqffffffffqh..", "..hqqqqqqqqqqh..", "...vhhhyyhhhv...", "..vvhhhffhhhvv..", "..vv.hhffhh.vv.."],
  "lamp-wick": ["....o.....", "....oy....", "...oyy....", "...oyyo...", "....yo....", "....k.....", "....k.....", "..bbbbb...", "..bdddb...", "..bbbbb..."],
  "door-key": ["..yyy.....", ".y...y....", ".y...y....", ".y...y....", "..yyy.....", "...y......", "...y......", "...yyy....", "...y......", "...yy....."],
  "library-card": ["..........", "cccccccccc", "cwwwwwwwwc", "cwkkkkwwwc", "cwwwwwwwwc", "cwkkkwwrwc", "cwwwwwrrrc", "cwkkwwwrwc", "cccccccccc", ".........."],
  "blue-glass": ["..........", ".....t....", "....ttt...", "...twtuu..", "..ttwttuu.", "..twtttuu.", "..ttttuuu.", "...ttuuu..", "....uuu...", ".........."],
  "lifted-word": ["...bbbb...", "...dddd...", "..s....s..", ".s......s.", ".s.kk.k.s.", ".s.k.kk.s.", ".s......s.", ".s......s.", "..s....s..", "...ssss..."],
  "star-pin": ["....y.....", "....y.....", "...ywy....", "yyywwwyyy.", ".yywwwyy..", "..yyyyy...", "..yy.yy...", ".yy...yy..", ".y.....y..", ".........."],
  "keepers-lamp": ["....yy....", "...y..y...", "..yyyyyy..", "..ytwwty..", "..ywwwwy..", "..ywwwwy..", "..ytwwty..", "..yyyyyy..", "...yyyy...", "..yyyyyy.."],
  "rain-page": ["..wwwwww..", "..wwwwwww.", "..wwtwwww.", "..wwwwtww.", "..wtwwwww.", "..wwwtwww.", "..wwwwwtw.", "..wtwwwww.", "..wwwwwww.", "..wwwwwww."],
  "small-scissors": [".s.....s..", ".ss...ss..", "..ss.ss...", "...sss....", "....k.....", "...sss....", ".dd.s.dd..", "d..d.d..d.", "d..d.d..d.", ".dd...dd.."],
  "gold-leaf": ["..........", "......yy..", "....yyyy..", "...yywyy..", "..yywyyy..", "..ywyyy...", "..wyyy....", "..dyy.....", ".d........", "d........."],
  "knotted-rope": ["..........", "...bbbb...", "..b....b..", "..b.bb.b..", "..bbccbb..", "...bccb...", "..bb..bb..", ".bb....cc.", "bb......cc", "b........c"],
  "second-lamp": ["....kk....", "...k..k...", "..dddddd..", "..dtwwtd..", "..dwwwwd..", "..dwwwwd..", "..dtwwtd..", "..dddddd..", "..........", ".........."],
};

/** Pictures that stand on their own ground, so need no edge. */
const BARE = /^(sylph|page-)/;
/** A mid tone that shows on a light ground and on a dark one. */
const EDGE = "#877c96";
/** How wide that edge is, in the drawing's own pixels. */
const LINE = 0.34;

export const Pixel = memo(function Pixel({ name, size }: { name: string; size?: number }) {
  const rows = PIXELS[name] ?? PIXELS.study;
  const wide = Math.max(...rows.map((row) => row.length));
  const inked = (x: number, y: number) => !!INK[rows[y]?.[x] ?? ""];
  // A thin edge along every side of the drawing that meets nothing.
  const edge: [x: number, y: number, width: number, height: number][] = [];
  if (!BARE.test(name)) {
    rows.forEach((row, y) => [...row].forEach((_, x) => {
      if (!inked(x, y)) return;
      if (!inked(x - 1, y)) edge.push([x - LINE, y - LINE, LINE, 1 + LINE * 2]);
      if (!inked(x + 1, y)) edge.push([x + 1, y - LINE, LINE, 1 + LINE * 2]);
      if (!inked(x, y - 1)) edge.push([x, y - LINE, 1, LINE]);
      if (!inked(x, y + 1)) edge.push([x, y + 1, 1, LINE]);
    }));
  }
  const pad = edge.length ? LINE : 0;
  return (
    <svg viewBox={`${-pad} ${-pad} ${wide + pad * 2} ${rows.length + pad * 2}`} width={size ?? "100%"} height={size ?? "100%"} shapeRendering="crispEdges" aria-hidden="true">
      {edge.map(([x, y, width, height]) => <rect key={`e${x} ${y} ${width}`} x={x} y={y} width={width} height={height} fill={EDGE} />)}
      {rows.flatMap((row, y) => [...row].map((ink, x) => (INK[ink] ? <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={INK[ink]} /> : null)))}
    </svg>
  );
});

/* ── Piles of material ── */

function pile(id: string): Cells {
  const grid = createGrid(id, 1, { x: 0, y: 0, z: 0 }, 9, 9, 9);
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: number) => fillBox(grid, x0, y0, z0, x1, y1, z1, block);
  if (id === "earth") {
    box(0, 0, 0, 8, 1, 8, B.soilDark);
    box(0, 2, 0, 8, 2, 8, B.soil);
    box(1, 3, 1, 7, 3, 7, B.soil);
    box(2, 4, 2, 6, 4, 6, B.grass);
    box(3, 5, 3, 4, 5, 4, B.grassLight);
  } else if (id === "timber") {
    for (const [y, x] of [[0, 0], [0, 3], [0, 6], [3, 1], [3, 5], [6, 3]]) {
      box(x, y, 0, x + 2, y + 1, 8, B.goldwood);
      box(x, y, 0, x + 2, y + 1, 0, B.plank);
      box(x, y, 8, x + 2, y + 1, 8, B.plank);
    }
  } else if (id === "stone") {
    box(0, 0, 0, 3, 2, 8, B.cobble);
    box(5, 0, 0, 8, 2, 8, B.stone);
    box(1, 3, 1, 7, 5, 4, B.stone);
    box(2, 6, 2, 5, 7, 4, B.cobble);
  } else {
    box(1, 0, 1, 7, 0, 7, B.goldwood);
    box(2, 1, 2, 6, 5, 6, B.lantern);
    for (const [x, z] of [[2, 2], [2, 6], [6, 2], [6, 6]]) box(x, 1, z, x, 5, z, B.goldwood);
    box(2, 6, 2, 6, 6, 6, B.goldwood);
    box(3, 7, 3, 5, 7, 5, B.goldwood);
  }
  return grid;
}

const makers = new Map<string, () => Cells | null>();
/** The same function for the same thing, so a picture is only ever asked for once. */
function maker(id: string): () => Cells | null {
  let make = makers.get(id);
  if (!make) {
    const [kind, name] = id.split(":") as [string, string];
    make = kind === "material" ? () => pile(name) : kind === "design" ? () => getBlueprint(name) : () => propModel(name as PropKind);
    makers.set(id, make);
  }
  return make;
}

/** What the cottage takes, so that an amount of material means something. */
export function cottageNeeds(resource: "earth" | "timber" | "stone" | "lumen"): number {
  const cottage = getBlueprint(BLUEPRINTS[0].id);
  return cottage ? costOfCells(cottage.data.filter((block) => block !== AIR), cottage.props.map((prop) => prop.kind))[resource] : 0;
}

/* ── Clothes: the avatar's own pieces, drawn flat from a three-quarter view ── */

type Face = { points: string; fill: string };
const drawn = new Map<string, { view: string; faces: Face[] }>();

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
/** Vertex colours are kept in linear light. */
const srgb = (v: number) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

async function drawWear(id: string) {
  const { wearModel } = await import("@/lib/world/actors/wear");
  const mesh = wearModel(id);
  if (!mesh) return null;
  const position = mesh.geometry.getAttribute("position");
  const colour = mesh.geometry.getAttribute("color");
  const index = mesh.geometry.index;
  // The avatar faces -z. What is worn on the back is seen from behind, everything else from the front.
  const behind = WEARABLES.find((wear) => wear.id === id)?.slot === "back" && id !== "wear:lantern-belt";
  const eye = unit([-0.55, 0.45, behind ? 0.7 : -0.7]);
  const right = unit(cross([0, 1, 0], eye));
  const up = cross(eye, right);
  const light = unit([-0.3, 1, behind ? 0.5 : -0.5]);
  const faces: (Face & { depth: number })[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const total = index ? index.count : position.count;
  for (let i = 0; i < total; i += 3) {
    const corners = [0, 1, 2].map((n) => (index ? index.getX(i + n) : i + n));
    const [a, b, c] = corners.map((v): V => [position.getX(v), position.getY(v), position.getZ(v)]);
    const normal = unit(cross(sub(b, a), sub(c, a)));
    if (dot(normal, eye) <= 0) continue;
    const shade = 0.66 + 0.34 * Math.max(0, dot(normal, light));
    const flat = [a, b, c].map((p) => {
      const x = dot(p, right), y = -dot(p, up);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      return `${(x * 100).toFixed(1)},${(y * 100).toFixed(1)}`;
    });
    const first = corners[0];
    const fill = `rgb(${[colour.getX(first), colour.getY(first), colour.getZ(first)].map((v) => srgb(v * shade)).join(",")})`;
    faces.push({ points: flat.join(" "), fill, depth: dot(a, eye) + dot(b, eye) + dot(c, eye) });
  }
  mesh.geometry.dispose();
  const side = Math.max(x1 - x0, y1 - y0) * 112;
  const view = [(x0 + x1) * 50 - side / 2, (y0 + y1) * 50 - side / 2, side, side].map((n) => n.toFixed(1)).join(" ");
  return { view, faces: faces.sort((a, b) => a.depth - b.depth) };
}

function WearArt({ id }: { id: string }) {
  const [ready, setReady] = useState(false);
  const art = drawn.get(id);
  useEffect(() => {
    if (drawn.has(id)) return;
    let gone = false;
    void drawWear(id).then((picture) => {
      if (picture) drawn.set(id, picture);
      if (!gone) setReady(true);
    }).catch(() => {});
    return () => {
      gone = true;
    };
  }, [id]);
  // A piece with no model of its own yet is drawn by hand.
  if (!art) return ready ? <Pixel name={id} /> : null;
  return (
    <svg viewBox={art.view} width="100%" height="100%" aria-hidden="true">
      {art.faces.map((face, i) => <polygon key={i} points={face.points} fill={face.fill} stroke={face.fill} strokeWidth={0.4} strokeLinejoin="round" />)}
    </svg>
  );
}

/** The picture of anything the Market sells or the story gives, by its catalogue id or keepsake id. */
export function Art({ sku }: { sku: string }) {
  const kind = sku.split(":")[0];
  if (kind === "wear") return <WearArt id={sku} />;
  if (kind === "theme" || kind === "unlock") return <ThemeArt sku={sku} />;
  if (kind === "blocks") return <BlockSetArt sku={sku} />;
  if (kind === "material" || kind === "design" || kind === "prop") return <Thumb id={sku} cells={maker(sku)} />;
  // Anything newer than this list is drawn as something for the desk.
  return <Pixel name={kind === "quest" || kind === "job" ? sku.slice(sku.indexOf(":") + 1) : sku} />;
}
