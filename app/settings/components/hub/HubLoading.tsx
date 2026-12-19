import { HubPage } from "./HubPage";
import { HubSkeleton } from "./HubStates";

/** Route-level loading.tsx body: the hub frame with a skeleton, no copy. */
export function HubLoading({ title, variant = "hero" }: { title: string; variant?: "hero" | "grid" | "list" }) {
  return (
    <div aria-busy="true">
      <HubPage title={title}>
        <HubSkeleton variant={variant} />
      </HubPage>
    </div>
  );
}
