// The glass lens bends what is behind floating glass at its rim. It needs a live backdrop, which only desktop has, so
// on tablets and phones there is nothing to build: floating glass there is frosted (theme/glass.ts).
import type { ResolvedGlass } from "../theme/glass";

export interface LensStyle { backdropFilter: string; backgroundColor: string; backgroundImage: string }

export const lensStyle: (width: number, height: number, radius: number, glass: ResolvedGlass) => (LensStyle & { key: string }) | null = () => null;

export const retainLens: (key: string | null) => () => void = () => () => undefined;
