/** The animals that can live on a person's island. Another kind is one more entry here and its model. */
import type { PetKind } from "../contracts";
import { createDragon, type DragonActor, type DragonInput } from "./dragon";

export type { PetWear } from "./dragon";
export type PetInput = DragonInput;
export type PetActor = DragonActor;

export const PETS: Record<PetKind, { label: string; defaultName: string; create(): PetActor }> = {
  dragon: { label: "Dragon", defaultName: "Ember", create: createDragon },
};
