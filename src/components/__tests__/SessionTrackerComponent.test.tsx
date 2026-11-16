import { act, useEffect } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetSettings, updateSettings } from "@/lib/settings";

const mounts = vi.hoisted(() => [] as string[]);

vi.mock("@rodrigo-barraza/components-library", () => ({
  SessionTrackerComponent: ({ projectId }: { projectId: string }) => {
    // The real loader records the page from an effect, so a mount = a visit.
    useEffect(() => {
      mounts.push(projectId);
    }, [projectId]);
    return null;
  },
}));
vi.mock("@/providers/AuthProvider", () => ({ useAuthEnabled: () => false }));
// The page the visitor is on: the tracker stays off on the admin pages whose
// content is other people's records.
const route = vi.hoisted(() => ({ pathname: "/containers" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }));

const { default: SessionTrackerComponent } =
  await import("../SessionTrackerComponent");

let unmount: (() => void) | null = null;

/** Server-render, then hydrate — the path a real page load takes. */
async function hydrate() {
  const container = document.createElement("div");
  container.innerHTML = renderToString(<SessionTrackerComponent />);
  document.body.append(container);
  await act(async () => {
    const root = hydrateRoot(container, <SessionTrackerComponent />);
    unmount = () => {
      root.unmount();
      container.remove();
    };
  });
}

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  mounts.length = 0;
  route.pathname = "/containers";
  resetSettings(); // the settings store caches its snapshot per module
});

describe("SessionTrackerComponent", () => {
  it("never mounts the tracker for a visitor who turned telemetry off", async () => {
    updateSettings({ telemetryEnabled: false });
    await hydrate();
    expect(mounts).toEqual([]);
  });

  it("mounts it once hydrated when telemetry is on", async () => {
    await hydrate();
    expect(mounts).toEqual(["portal"]);
  });

  it("never records a page of other people's records: no replay of testers or visitors exists to read", async () => {
    for (const pathname of [
      "/playtests",
      "/playtests/anything",
      "/web-analytics",
      "/web-analytics/G-XXXX/sessions",
    ]) {
      route.pathname = pathname;
      await hydrate();
      act(() => unmount?.());
      unmount = null;
    }
    expect(mounts).toEqual([]);
    // …and a page that merely starts with the same letters is still tracked.
    route.pathname = "/playtestsish";
    await hydrate();
    expect(mounts).toEqual(["portal"]);
  });
});
