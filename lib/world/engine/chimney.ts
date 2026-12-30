/** Where the smoke of a finished starter cottage comes from: the top of its stone chimney. */
import { placedDesign } from "../build/projects";
import { BLOCKS } from "../blocks";
import type { Vec3, VoxelGrid, WorldDoc } from "../contracts";
import { BLUEPRINTS } from "../gen/blueprints";

export function chimneyOf(doc: Pick<WorldDoc, "projects" | "blueprints">, grid: Pick<VoxelGrid, "origin" | "cell">): Vec3 | null {
  const project = doc.projects.find((entry) => entry.blueprint === BLUEPRINTS[0].id);
  const design = project && placedDesign(project, doc.blueprints);
  if (!project || !design) return null;
  const cap = BLOCKS.findIndex((entry) => entry?.key === "cobble");
  for (let y = design.ny - 1; y >= 0; y--) {
    let x = 0;
    let z = 0;
    let found = 0;
    for (let k = 0; k < design.nz; k++)
      for (let i = 0; i < design.nx; i++)
        if (design.data[i + design.nx * (k + design.nz * y)] === cap) {
          x += i + 0.5;
          z += k + 0.5;
          found++;
        }
    if (!found) continue;
    const { origin, cell } = grid;
    return { x: origin.x + (project.cx + x / found) * cell, y: origin.y + (project.cy + y + 1) * cell, z: origin.z + (project.cz + z / found) * cell };
  }
  return null;
}
