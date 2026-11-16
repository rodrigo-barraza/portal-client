import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The admin gate reads the session and the request's host: both mocked, so
// each case says who is asking and from where.
const session = vi.fn();
const host = vi.fn();
vi.mock("@/auth", () => ({ auth: () => session(), AUTH_ENABLED: true }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: host() }),
}));

const SESSION = "fedcba9876543210fedcba9876543210";
const ADMIN = { user: { roles: ["admin"] } };

const call = async (path: string[], query = "") => {
  const { GET } = await import("../[...path]/route");
  return GET(
    new Request(
      `https://portal.rod.dev/api/playtests/${path.join("/")}${query}`,
    ),
    {
      params: Promise.resolve({ path }),
    },
  );
};

describe("/api/playtests/*", () => {
  const upstream = vi.fn();

  beforeEach(() => {
    vi.stubEnv("SESSIONS_SERVICE_URL", "http://sessions.internal:5580/");
    vi.stubEnv("SESSIONS_STATS_API_SECRET", "the-stats-secret");
    vi.stubGlobal("fetch", upstream);
    upstream.mockResolvedValue(
      Response.json({ success: true, data: { farms: [], total: 0 } }),
    );
    host.mockReturnValue("portal.rod.dev");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    upstream.mockReset();
    session.mockReset();
  });

  it("refuses anybody but the admin on the public host, and asks sessions-service nothing", async () => {
    for (const who of [
      null,
      { user: { roles: [] } },
      { user: { roles: ["viewer"] } },
    ]) {
      session.mockResolvedValue(who);
      const answer = await call(["farms"]);
      expect(answer.status).toBe(403);
      expect(answer.headers.get("cache-control")).toContain("no-store");
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("reads the game stats for the admin, with the secret added here", async () => {
    session.mockResolvedValue(ADMIN);
    const answer = await call(
      ["farms"],
      "?limit=200&offset=0&order=farm&after=ranch-1&secret=x&path=../projects",
    );
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({
      success: true,
      data: { farms: [], total: 0 },
    });
    expect(answer.headers.get("cache-control")).toContain("private");

    const [url, init] = upstream.mock.calls[0] as [URL, RequestInit];
    // Only the stats paths and the query keys sessions-service reads.
    expect(String(url)).toBe(
      "http://sessions.internal:5580/stats/game/farms?limit=200&offset=0&after=ranch-1&order=farm",
    );
    expect(new Headers(init.headers).get("x-api-secret")).toBe(
      "the-stats-secret",
    );
  });

  it("lets a private-network host through as the middleware does", async () => {
    session.mockResolvedValue(null);
    host.mockReturnValue("192.168.86.20:4000");
    const answer = await call(["sessions", SESSION]);
    expect(answer.status).toBe(200);
    expect(String((upstream.mock.calls[0] as [URL])[0])).toBe(
      `http://sessions.internal:5580/stats/game/sessions/${SESSION}`,
    );
  });

  it("reads no path but the game stats' own", async () => {
    session.mockResolvedValue(ADMIN);
    for (const path of [
      ["projects"],
      ["..", "projects"],
      ["sessions", "not-a-session"],
      ["feedback", SESSION, "shot", "more"],
      ["summary", "x"],
    ]) {
      expect((await call(path)).status).toBe(404);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("passes a screenshot through as the image it is", async () => {
    session.mockResolvedValue(ADMIN);
    upstream.mockResolvedValue(
      new Response(new Uint8Array([137, 80, 78, 71]), {
        headers: { "content-type": "image/png" },
      }),
    );
    const answer = await call(["feedback", SESSION, "shot"]);
    expect(answer.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(
      new Uint8Array([137, 80, 78, 71]),
    );
  });

  it("says so when the service is not configured or does not answer", async () => {
    session.mockResolvedValue(ADMIN);
    vi.stubEnv("SESSIONS_STATS_API_SECRET", "");
    expect((await call(["summary"])).status).toBe(503);
    vi.stubEnv("SESSIONS_STATS_API_SECRET", "the-stats-secret");
    upstream.mockRejectedValue(new Error("connect ECONNREFUSED"));
    expect((await call(["summary"])).status).toBe(502);
  });
});
