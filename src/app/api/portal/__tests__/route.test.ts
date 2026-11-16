import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The admin gate reads the session and the request's host: both mocked, so
// each case says who is asking and from where.
const session = vi.fn();
const host = vi.fn();
vi.mock("@/auth", () => ({ auth: () => session(), AUTH_ENABLED: true }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: host() }),
}));

const ADMIN = { user: { roles: ["admin"] } };

const call = async (
  path: string[],
  { query = "", method = "GET", headers = {} as Record<string, string> } = {},
) => {
  const route = await import("../[...path]/route");
  const handler = route[method as "GET" | "POST" | "DELETE"];
  return handler(
    new Request(
      `https://portal.rod.dev/api/portal/${path.map(encodeURIComponent).join("/")}${query}`,
      { method, headers },
    ),
    { params: Promise.resolve({ path }) },
  );
};

describe("/api/portal/*", () => {
  const upstream = vi.fn();

  beforeEach(() => {
    vi.stubEnv("PORTAL_SERVICE_URL", "http://portal.internal:4001/");
    vi.stubEnv("PORTAL_SERVICE_API_SECRET", "the-portal-secret");
    vi.stubGlobal("fetch", upstream);
    upstream.mockResolvedValue(Response.json({ services: [] }));
    host.mockReturnValue("portal.rod.dev");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    upstream.mockReset();
    session.mockReset();
  });

  it("refuses anybody but the admin on the public host, and asks portal-service nothing", async () => {
    for (const who of [
      null,
      { user: { roles: [] } },
      { user: { roles: ["viewer"] } },
    ]) {
      session.mockResolvedValue(who);
      for (const method of ["GET", "POST", "DELETE"]) {
        const answer = await call(["containers", "web", "restart"], { method });
        expect(answer.status).toBe(403);
        expect(answer.headers.get("cache-control")).toContain("no-store");
      }
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("serves a private-network host without a session, as the middleware trusts it", async () => {
    session.mockResolvedValue(null);
    host.mockReturnValue("192.168.86.20:4000");
    expect((await call(["services"])).status).toBe(200);
  });

  it("forwards the admin's request with the secret added here, and nothing of the page's own", async () => {
    session.mockResolvedValue(ADMIN);
    upstream.mockResolvedValue(
      new Response("partial", {
        status: 206,
        headers: {
          "content-type": "image/png",
          "content-range": "bytes 0-6/100",
          "content-disposition": 'inline; filename="f #1.png"',
          "set-cookie": "upstream=1",
          "cache-control": "public, max-age=3600",
        },
      }),
    );
    const answer = await call(
      ["object-store", "buckets", "my bucket", "download", "dir", "f #1.png"],
      {
        query: "?inline=true&prefix=a%2Fb",
        headers: {
          range: "bytes=0-6",
          cookie: "authjs.session-token=the-admins",
          authorization: "Bearer x",
          "x-api-secret": "a page's own guess",
        },
      },
    );
    expect(answer.status).toBe(206);
    expect(await answer.text()).toBe("partial");
    expect(answer.headers.get("content-range")).toBe("bytes 0-6/100");
    expect(answer.headers.get("content-disposition")).toBe(
      'inline; filename="f #1.png"',
    );
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(answer.headers.get("cache-control")).toBe("private, no-store");
    // A stored file opened on the portal's own origin runs nothing there.
    expect(answer.headers.get("content-security-policy")).toBe("sandbox");
    expect(answer.headers.get("x-content-type-options")).toBe("nosniff");

    const [url, init] = upstream.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe(
      "http://portal.internal:4001/object-store/buckets/my%20bucket/download/dir/f%20%231.png?inline=true&prefix=a%2Fb",
    );
    const sent = new Headers(init.headers);
    expect(sent.get("x-api-secret")).toBe("the-portal-secret");
    expect(sent.get("range")).toBe("bytes=0-6");
    expect(sent.get("cookie")).toBeNull();
    expect(sent.get("authorization")).toBeNull();
    expect(init.method).toBe("GET");
  });

  it("sandboxes a stored file it serves, so nothing in it runs on the portal's origin", async () => {
    session.mockResolvedValue(ADMIN);
    upstream.mockResolvedValue(
      new Response(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>steal()</script></svg>',
        {
          headers: {
            "content-type": "image/svg+xml",
            "content-disposition": 'inline; filename="x.svg"',
            "content-security-policy": "default-src *",
          },
        },
      ),
    );
    const answer = await call(
      ["object-store", "buckets", "b", "download", "x.svg"],
      {
        query: "?inline=true",
      },
    );
    expect(answer.headers.get("content-type")).toBe("image/svg+xml");
    expect(answer.headers.get("content-security-policy")).toBe("sandbox");
    expect(answer.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("sends a decoded body without the encoded length, and a plain one with its own", async () => {
    session.mockResolvedValue(ADMIN);
    upstream.mockResolvedValue(
      new Response('{"services":[]}', {
        headers: {
          "content-type": "application/json",
          "content-encoding": "gzip",
          "content-length": "12",
        },
      }),
    );
    const decoded = await call(["services"]);
    expect(decoded.headers.get("content-length")).toBeNull();
    expect(decoded.headers.get("content-encoding")).toBeNull();
    expect(await decoded.text()).toBe('{"services":[]}');

    upstream.mockResolvedValue(
      new Response("abc", {
        headers: { "content-type": "text/plain", "content-length": "3" },
      }),
    );
    expect((await call(["services"])).headers.get("content-length")).toBe("3");
  });

  it("keeps a segment's own slash inside it, and forwards an action as the page sent it", async () => {
    session.mockResolvedValue(ADMIN);
    await call(["containers", "web/1", "restart"], {
      method: "POST",
      query: "?device=nas",
    });
    const [url, init] = upstream.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe(
      "http://portal.internal:4001/containers/web%2F1/restart?device=nas",
    );
    expect(init.method).toBe("POST");
  });

  it("passes a log stream through as it comes, unbuffered", async () => {
    session.mockResolvedValue(ADMIN);
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("data: one\n\n"));
        controller.close();
      },
    });
    upstream.mockResolvedValue(
      new Response(stream, {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const answer = await call(["logs", "web"], {
      query: "?tail=200&follow=1",
      headers: { "last-event-id": "41" },
    });
    expect(answer.headers.get("content-type")).toBe("text/event-stream");
    expect(answer.headers.get("x-accel-buffering")).toBe("no");
    expect(await answer.text()).toBe("data: one\n\n");
    const [, init] = upstream.mock.calls[0] as [URL, RequestInit];
    expect(new Headers(init.headers).get("last-event-id")).toBe("41");
  });

  it("forwards only portal-service's own route groups", async () => {
    session.mockResolvedValue(ADMIN);
    for (const path of [
      [],
      ["health"],
      ["not-a-group"],
      ["services", "..", "health"],
      ["services", ""],
      ["services", "."],
    ]) {
      expect((await call(path)).status, path.join("/")).toBe(404);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("says so when portal-service is not configured, or does not answer", async () => {
    session.mockResolvedValue(ADMIN);
    vi.stubEnv("PORTAL_SERVICE_API_SECRET", "");
    expect((await call(["services"])).status).toBe(503);
    vi.stubEnv("PORTAL_SERVICE_API_SECRET", "the-portal-secret");
    upstream.mockRejectedValue(new TypeError("fetch failed"));
    expect((await call(["services"])).status).toBe(502);
  });
});
