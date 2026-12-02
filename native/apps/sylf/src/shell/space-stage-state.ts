// Pure state machine for SpaceStage keep-alive mounting. Kept React-Native-free so transitions
// can be verified directly in Node unit tests.
import type { SpaceId } from "@sylf/spaces";

export interface SpaceStageState {
  current: SpaceId;
  leaving: SpaceId | null;
  visited: readonly SpaceId[];
  direction: number;
}

export function createSpaceStageState(initial: SpaceId): SpaceStageState {
  return { current: initial, leaving: null, visited: [initial], direction: 0 };
}

export function transitionSpaceStage(
  state: SpaceStageState,
  next: SpaceId,
  direction: number,
): SpaceStageState {
  if (state.current === next) return state;
  const visited = state.visited.includes(next) ? state.visited : [...state.visited, next];
  return { current: next, leaving: state.current, visited, direction };
}

export function finishLeavingSpace(
  state: SpaceStageState,
  id: SpaceId,
  options?: { unmount?: readonly SpaceId[] },
): SpaceStageState {
  if (state.leaving !== id) return state;
  const shouldUnmount = options?.unmount?.includes(id) && state.current !== id;
  const visited = shouldUnmount ? state.visited.filter((space) => space !== id) : state.visited;
  return { ...state, leaving: null, visited };
}
