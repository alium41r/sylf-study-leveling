"use client";

import { Notice } from "./components/Screens";

export default function WorldError({ unstable_retry }: { error: Error; unstable_retry: () => void }) {
  return (
    <div role="alert">
      <Notice title="Sylf World stopped" action={{ label: "Try again", run: unstable_retry }}>
        Something went wrong while showing this page. Anything already saved is safe.
      </Notice>
    </div>
  );
}
