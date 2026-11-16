import { afterEach, describe, expect, it, vi } from "vitest";

// The shared gate is replaced by a marker, so each case shows whether the
// request reached it; AUTH_ENABLED is set per case, as the module reads it once.
const reachedTheGate = () => new Response("gate", { status: 200 });

async function loadProxy(authEnabled: boolean) {
  vi.resetModules();
  vi.doMock("@/auth", () => ({ auth: vi.fn(), AUTH_ENABLED: authEnabled }));
  vi.doMock("@rodrigo-barraza/utilities-library/nextjs", () => ({
    createAuthMiddleware: () => async () => reachedTheGate(),
  }));
  return (await import("../proxy")).proxy;
}

const request = (url: string, host: string) =>
  new Request(url, { headers: { host } });

afterEach(() => {
  vi.doUnmock("@/auth");
  vi.doUnmock("@rodrigo-barraza/utilities-library/nextjs");
});

describe("proxy", () => {
  it("refuses a public host's pages when the Google sign-in is not configured", async () => {
    const proxy = await loadProxy(false);
    for (const path of ["/", "/containers", "/settings"]) {
      const answer = await proxy(
        request(`https://portal.rod.dev${path}`, "portal.rod.dev"),
      );
      expect(answer.status, path).toBe(503);
    }
  });

  it("still hands the API routes and private hosts to the gate", async () => {
    const proxy = await loadProxy(false);
    const api = await proxy(
      request("https://portal.rod.dev/api/portal/services", "portal.rod.dev"),
    );
    expect(await api.text()).toBe("gate");
    const lan = await proxy(
      request("http://192.168.86.20:4000/containers", "192.168.86.20:4000"),
    );
    expect(await lan.text()).toBe("gate");
  });

  it("hands every request to the gate when the sign-in is configured", async () => {
    const proxy = await loadProxy(true);
    const page = await proxy(
      request("https://portal.rod.dev/containers", "portal.rod.dev"),
    );
    expect(await page.text()).toBe("gate");
  });
});
