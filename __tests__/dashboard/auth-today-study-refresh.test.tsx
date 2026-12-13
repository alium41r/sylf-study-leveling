// @vitest-environment jsdom
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth, type UserStats } from "@/app/components/AuthProvider";

const user = { id: 1, username: "study_qa", todayStudyMinutes: 3, todayStudySeconds: 180 } as UserStats;
function Probe() {
  const auth = useAuth();
  return <><output data-testid="today">{auth.user?.todayStudyMinutes}</output><button onClick={() => void auth.refreshStats()}>Refresh</button></>;
}
const stats = (minutes: number) => new Response(JSON.stringify({ ...user, todayStudyMinutes: minutes, todayStudySeconds: minutes * 60 }));

describe("today's study time after a session settles", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads again when a refresh is requested while an older read is in flight", async () => {
    let finishFirst!: (response: Response) => void;
    const fetcher = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>(resolve => { finishFirst = resolve; }))
      .mockResolvedValue(stats(12));
    vi.stubGlobal("fetch", fetcher);
    render(<AuthProvider initialUser={user}><Probe /></AuthProvider>);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText("Refresh"));
    await act(async () => finishFirst(stats(3)));
    await waitFor(() => expect(screen.getByTestId("today").textContent).toBe("12"));
  });

  it("re-reads when the tab becomes visible after a long time hidden", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fetcher = vi.fn().mockResolvedValue(stats(3));
    vi.stubGlobal("fetch", fetcher);
    render(<AuthProvider initialUser={user}><Probe /></AuthProvider>);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    fetcher.mockResolvedValue(stats(9));
    vi.setSystemTime(Date.now() + 60_000);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await waitFor(() => expect(screen.getByTestId("today").textContent).toBe("9"));
    vi.useRealTimers();
  });
});
