// The dashboard seeds the signed-in user from its bootstrap. A copy without the Resources fields used to replace the full
// stats, so the Resources space vanished whenever that answer landed last (often when the installed app was reopened).
import { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/app/components/AuthProvider";
import { clearClientCache } from "@/lib/client-data-cache";

type Auth = ReturnType<typeof useAuth>;
let auth: Auth | null = null;
const see = (value: Auth) => { auth = value; };
function Probe() {
  const value = useAuth();
  useEffect(() => see(value));
  return null;
}

const base = { id: 7, username: "student", level: 3 } as unknown as NonNullable<Auth["user"]>;

beforeEach(() => {
  clearClientCache();
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  auth = null;
});

describe("the Resources space survives the dashboard's copy of the user", () => {
  it("keeps the status and request count when the seeded copy has none", () => {
    render(<AuthProvider initialUser={{ ...base, resources: "approved", resourceRequests: 2 }}><Probe /></AuthProvider>);
    act(() => auth!.seedUser!({ ...base, level: 4 }));
    expect(auth!.user?.level).toBe(4);
    expect(auth!.user?.resources).toBe("approved");
    expect(auth!.user?.resourceRequests).toBe(2);
  });

  it("takes a newer status when the seeded copy carries one", () => {
    render(<AuthProvider initialUser={{ ...base, resources: "approved" }}><Probe /></AuthProvider>);
    act(() => auth!.seedUser!({ ...base, resources: "revoked" }));
    expect(auth!.user?.resources).toBe("revoked");
  });

  it("never carries one account's status to another", () => {
    render(<AuthProvider initialUser={{ ...base, resources: "approved" }}><Probe /></AuthProvider>);
    act(() => auth!.seedUser!({ ...base, id: 8 }));
    expect(auth!.user?.id).toBe(8);
    expect(auth!.user?.resources).toBeUndefined();
  });
});
