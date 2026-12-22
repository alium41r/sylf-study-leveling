import { it } from "vitest";
import { meshGrid } from "@/lib/world/voxel/mesh";
import { propModel } from "@/lib/world/props";
it("k", () => {
  for (const k of ["chair","table-long","table-round","table-small","table-low","carrel","armchair","sofa","stool","floor-cushion","bookcase-tall","bookcase-tall-b","bookcase-low","floor-lamp","book-cart","globe","pots","planter","rug","bench","desk"] as const) {
    const g = propModel(k);
    process.stdout.write(`K ${k} ${(meshGrid(g)!.index.length)/3} ${g.nx*g.cell}x${g.ny*g.cell}x${g.nz*g.cell}\n`);
  }
});
