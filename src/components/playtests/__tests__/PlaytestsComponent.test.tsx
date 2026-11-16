import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlaytestsComponent from "../../PlaytestsComponent";

vi.mock(
  "@rodrigo-barraza/components-library",
  () => import("../../__tests__/componentsLibraryStub"),
);

const SESSION = "2766cdaca0c12669e4a884101e2c91e8";

// The first playtest's one farm, as /api/playtests/* answers for it.
const FARM = {
  farmId: "ranch-1794354839",
  install: "4dd81a0b59cf7b50a652c06080661f8e",
  installs: [
    "4dd81a0b59cf7b50a652c06080661f8e",
    "e80543028d99f79cf8730bf952a8a9ab",
  ],
  account: { id: "steam:76561197965261780", name: "rodrigoo" },
  keeper: "4dd81a0b59cf7b50a652c06080661f8e",
  row: {
    name: "Super",
    tile_shape: "square",
    board_w: 128,
    board_d: 128,
    mode: "team",
    terms: { playMode: "coop" },
    rancher: "foil-pentagon",
    rancher_name: "Rodrigo",
    rancher_last_name: "B",
    pet: "cat",
    pet_name: "Dawg",
    created_at: "2026-11-10T23:53:59Z",
    options: { biomeCode: "s21" },
  },
  rowAt: "2026-11-11T00:00:20.099Z",
  stats: { played_minutes: 19.3, day: 2, season: "spring" },
  statsAt: "2026-11-11T00:19:28.031Z",
  statsFrom: "4dd81a0b59cf7b50a652c06080661f8e",
  sessions: [SESSION, "341954d82bb971f1ded396e72f7e9885"],
  playedIn: [SESSION, "341954d82bb971f1ded396e72f7e9885"],
  lastPlayed: "2026-11-11T00:19:31.771Z",
  firstSeen: "2026-11-10T23:53:59.198Z",
  lastSeen: "2026-11-11T00:19:31.771Z",
};

const SESSION_ROW = {
  sessionId: SESSION,
  install: FARM.install,
  account: { id: "steam:76561197965261780", name: "rodrigoo" },
  country: "CA",
  build: { version: "0.1.0", sha: "6a7f77862b", profile: "ship" },
  firstSeen: "2026-11-10T23:45:33.000Z",
  lastSeen: "2026-11-11T00:19:33.000Z",
  durationMs: 34 * 60_000,
  events: 1543,
  endedAt: "2026-11-11T00:19:33.000Z",
  endReason: "quit",
  crashedAt: null,
  farms: [FARM.farmId],
};

const ANSWERS: Record<string, unknown> = {
  summary: {
    range: { from: null, to: "2026-11-15T00:00:00.000Z", tz: "UTC" },
    sessions: 2,
    installs: 2,
    accounts: 2,
    crashed: 0,
    events: 3283,
    actions: 5369,
    kinds: [],
    refusals: [
      { words: "That wants the sickle!", count: 6, times: 6, sessions: 1 },
    ],
    ui: [],
    deeds: [],
    perDay: [],
    funnel: [
      { stage: "splash", sessions: 2 },
      { stage: "playing", sessions: 2 },
    ],
  },
  farms: { farms: [FARM], total: 1, limit: 200, offset: 0 },
  sessions: { sessions: [SESSION_ROW], total: 1, limit: 25, offset: 0 },
  feedback: { reports: [], more: false },
  [`sessions/${SESSION}`]: {
    session: {
      ...SESSION_ROW,
      facts: { os: "windows", threads: 32 },
      crash: null,
      lastStats: null,
    },
    events: [
      {
        _id: "1",
        t: "2026-11-10T23:45:33.000Z",
        k: "stage",
        stage: "title",
        from: "splash",
      },
      {
        _id: "2",
        t: "2026-11-11T00:00:12.077Z",
        k: "farm",
        farm: FARM.farmId,
        row: FARM.row,
        opened: true,
      },
      {
        _id: "3",
        t: "2026-11-11T00:13:40.717Z",
        k: "toast",
        words: "That wants the sickle!",
        refusal: true,
      },
    ],
    truncated: false,
  },
};

/** The answer to a read of a later page, or nothing to read the default. */
let LATER: (path: string, query: URLSearchParams) => unknown = () => undefined;

describe("PlaytestsComponent", () => {
  const asked: string[] = [];

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const url = new URL(input, "https://portal.rod.dev");
        expect(url.pathname.startsWith("/api/playtests/")).toBe(true);
        const path = url.pathname.slice("/api/playtests/".length);
        asked.push(path);
        const later = LATER(path, url.searchParams);
        if (later instanceof Response) return later;
        return Response.json({
          success: true,
          data: later ?? ANSWERS[path],
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    asked.length = 0;
    LATER = () => undefined;
  });

  it("shows the farms by type, the farm, the sessions and where testers were refused", async () => {
    render(<PlaytestsComponent />);
    // In the farm list, and by name in the session that played it.
    await waitFor(() => expect(screen.getAllByText("Super")).toHaveLength(2));
    // Farms by tiles, size, play and biome each count the one farm.
    for (const value of ["square", "128×128", "co-op", "s21"])
      expect(screen.getAllByText(value).length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 started · 2 plays · 19 min").length).toBe(4);
    expect(screen.getByText("Rodrigo B")).toBeTruthy();
    expect(await screen.findByText("rodrigoo")).toBeTruthy();
    expect(screen.getByText("That wants the sickle!")).toBeTruthy();
    expect(screen.getByText("No report sent yet.")).toBeTruthy();
    // rrweb records nothing under the page's root.
    expect(
      document
        .querySelector(".playtests-component")
        ?.classList.contains("rr-block"),
    ).toBe(true);
    // Every read goes through the admin-only route, never to a service.
    expect(new Set(asked)).toEqual(
      new Set(["summary", "farms", "sessions", "feedback"]),
    );
  });

  it("opens a session's timeline, record by record", async () => {
    render(<PlaytestsComponent />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Open the session started/ }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(
          "farm Super: square tiles 128×128, co-op, farmer foil-pentagon (Rodrigo B), pet cat Dawg, biome s21",
        ),
      ).toBeTruthy(),
    );
    expect(screen.getByText("✗ That wants the sickle!")).toBeTruthy();
    // The farm opened 14 min 39 s after the session's first record.
    expect(screen.getByText("14:39")).toBeTruthy();
    // …and the timeline, too, is out of every recording.
    expect(
      document
        .querySelector(".playtests-component")
        ?.classList.contains("rr-block"),
    ).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Back to the playtests" }),
    );
    expect((await screen.findAllByText("Super")).length).toBeGreaterThan(0);
  });

  it("reads a long session on past its first page", async () => {
    const detail = ANSWERS[`sessions/${SESSION}`] as Record<string, unknown>;
    const lastOfFirst = "1794354839000:" + SESSION + ":0000000000000000:0002";
    LATER = (path, query) => {
      if (path !== `sessions/${SESSION}`) return undefined;
      if (!query.get("after"))
        return { ...detail, truncated: true, next: lastOfFirst };
      expect(query.get("after")).toBe(lastOfFirst);
      return {
        ...detail,
        events: [
          {
            _id: "4",
            t: "2026-11-11T00:19:33.000Z",
            k: "end",
            reason: "quit",
          },
        ],
        truncated: false,
        next: null,
      };
    };
    render(<PlaytestsComponent />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Open the session started/ }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Read on" }));
    expect(await screen.findByText("end (quit)")).toBeTruthy();
    // The session's end is read, and there is nothing left to read on to.
    expect(screen.queryByRole("button", { name: "Read on" })).toBeNull();
    expect(screen.getByText("✗ That wants the sickle!")).toBeTruthy();
  });

  it("keeps the feedback it has when older reports fail, and reads them once on retry", async () => {
    const report = (id: string, t: string, text: string) => ({
      id: id.repeat(32),
      t,
      receivedAt: t,
      install: FARM.install,
      session: null,
      country: "CA",
      text,
      facts: {},
      shot: null,
    });
    let failures = 1;
    LATER = (path, query) => {
      if (path !== "feedback") return undefined;
      if (!query.get("before"))
        return {
          reports: [
            report(
              "a",
              "2026-11-11T00:10:00.000Z",
              "The cow walked through the fence.",
            ),
          ],
          more: true,
        };
      if (failures-- > 0)
        return Response.json(
          { success: false, error: "sessions-service did not answer" },
          { status: 502 },
        );
      return {
        reports: [
          report("b", "2026-11-11T00:05:00.000Z", "The hopper never filled."),
        ],
        more: false,
      };
    };
    render(<PlaytestsComponent />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Older reports" }),
    );
    expect(
      await screen.findByText("sessions-service did not answer"),
    ).toBeTruthy();
    // The page it had stays.
    expect(screen.getByText("The cow walked through the fence.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("The hopper never filled.")).toBeTruthy();
    expect(screen.getAllByText("The hopper never filled.")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Older reports" })).toBeNull();
  });

  it("counts in the table only the sessions that stood on a farm", async () => {
    // Founded from the menu by one session, never walked into.
    const unplayed = {
      ...FARM,
      farmId: "ranch-1794399999",
      row: { ...FARM.row, name: "Moss" },
      sessions: ["d".repeat(32)],
      playedIn: [],
      lastPlayed: null,
    };
    LATER = (path) =>
      path === "farms"
        ? { farms: [FARM, unplayed], total: 2, limit: 200, offset: 0 }
        : undefined;
    render(<PlaytestsComponent />);
    const row = (await screen.findByText("Moss")).closest("tr");
    expect(row).toBeTruthy();
    const cells = [...(row as HTMLTableRowElement).querySelectorAll("td")].map(
      (cell) => cell.textContent,
    );
    // Testers, plays, played, last played: one tester, no play, never entered.
    expect(cells).toContain("never entered");
    expect(cells[4]).toBe("0");
  });

  it("says when a session's page is cut and its service names no cursor", async () => {
    const detail = ANSWERS[`sessions/${SESSION}`] as Record<string, unknown>;
    LATER = (path) =>
      path === `sessions/${SESSION}`
        ? { ...detail, truncated: true, next: undefined }
        : undefined;
    render(<PlaytestsComponent />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Open the session started/ }),
    );
    expect(
      await screen.findByText(/sends no cursor to read on from/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Read on" })).toBeNull();
  });
});
