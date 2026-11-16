import { describe, expect, it } from "vitest";
import {
  buildOf,
  farmKind,
  kindsOf,
  lineOf,
  offsetOf,
  wasStarted,
} from "../playtestFormat";
import type { PlaytestFarmRow, PlaytestRecord } from "@/types/playtests";

// Rows as the game writes them: a farm's own (`SavedRanch`), and a guest's
// view of a farm another game keeps (the board and terms as Rust prints them).
const own = {
  name: "Super",
  tile_shape: "square",
  board_w: 128,
  board_d: 128,
  mode: "team",
  terms: { playMode: "coop", cabins: "shared" },
  rancher: "foil-pentagon",
  rancher_name: "Rodrigo",
  rancher_last_name: "B",
  pet: "cat",
  pet_name: "Dawg",
  created_at: "2026-11-10T23:53:59Z",
  options: { biomeCode: "s21", continent: "afrotropical" },
};
const view = {
  kept_elsewhere: true,
  board: "Board { w: 128, d: 128, shape: Square, form: Polygon }",
  terms_now: "Terms { play: Coop, cabins: Shared }",
  options: { biomeCode: "s21" },
};

const farm = (fields: Partial<PlaytestFarmRow>): PlaytestFarmRow => ({
  farmId: "ranch-1",
  install: "a".repeat(32),
  installs: ["a".repeat(32)],
  account: null,
  keeper: "a".repeat(32),
  row: own,
  rowAt: null,
  stats: { played_minutes: 19.3, day: 2, season: "spring" },
  statsAt: null,
  statsFrom: "a".repeat(32),
  sessions: ["s1", "s2"],
  playedIn: ["s1", "s2"],
  firstSeen: "2026-11-10T23:53:59.198Z",
  lastSeen: "2026-11-11T00:19:31.771Z",
  ...fields,
});

const record = (
  k: string,
  fields: Record<string, unknown>,
): PlaytestRecord => ({
  _id: "r",
  t: "2026-11-10T23:53:59.000Z",
  k,
  ...fields,
});

describe("farmKind", () => {
  it("reads a farm's own row", () => {
    expect(farmKind(own)).toEqual({
      tiles: "square",
      size: "128×128",
      play: "co-op",
      biome: "s21",
    });
    expect(
      farmKind({ ...own, tile_shape: "hex", terms: { playMode: "versus" } }),
    ).toMatchObject({
      tiles: "hex",
      play: "versus",
    });
    expect(farmKind({ ...own, mode: "solo" }).play).toBe("solo");
  });

  it("names a circle farm by its round form, from a row or a printed board", () => {
    expect(farmKind({ ...own, tile_form: "round" }).tiles).toBe("circle");
    expect(
      farmKind({
        ...view,
        board: "Board { w: 96, d: 96, shape: Square, form: Round }",
      }),
    ).toMatchObject({
      tiles: "circle",
      size: "96×96",
    });
  });

  it("reads a guest's view: its mode when it carries one, else only versus", () => {
    expect(farmKind(view)).toEqual({
      tiles: "square",
      size: "128×128",
      play: null,
      biome: "s21",
    });
    expect(farmKind({ ...view, mode: "solo", role: "visitor" }).play).toBe(
      "solo",
    );
    expect(farmKind({ ...view, mode: "team" }).play).toBe("co-op");
    expect(
      farmKind({ ...view, terms_now: "Terms { play: Versus }" }).play,
    ).toBe("versus");
  });

  it("says nothing it does not know", () => {
    expect(farmKind(null)).toEqual({
      tiles: null,
      size: null,
      play: null,
      biome: null,
    });
  });
});

describe("kindsOf", () => {
  it("counts every farm in each dimension, with its starts, plays and minutes", () => {
    const kinds = kindsOf([
      farm({}),
      farm({
        farmId: "ranch-2",
        row: { ...own, tile_form: "round" },
        sessions: ["s3"],
        playedIn: ["s3"],
      }),
      // Founded before it was recorded: not started here.
      farm({
        farmId: "ranch-3",
        row: { ...own, created_at: "2026-11-01T00:00:00Z" },
        stats: null,
      }),
      farm({
        farmId: "ranch-4",
        row: view,
        keeper: null,
        stats: { played_minutes: 5 },
      }),
    ]);
    expect(kinds.tiles).toEqual([
      {
        value: "square",
        farms: 3,
        started: 1,
        plays: 6,
        minutes: 19.3 + 0 + 5,
      },
      { value: "circle", farms: 1, started: 1, plays: 1, minutes: 19.3 },
    ]);
    expect(kinds.play.map((count) => [count.value, count.farms])).toEqual([
      ["co-op", 3],
      ["unknown", 1],
    ]);
    expect(kinds.biome).toHaveLength(1);
  });

  it("plays a farm only in the sessions that stood on it", () => {
    // Founded from the menu, never entered: a session named it, none played it.
    const unplayed = kindsOf([farm({ sessions: ["s1"], playedIn: [] })]);
    expect(unplayed.tiles).toEqual([
      { value: "square", farms: 1, started: 1, plays: 0, minutes: 19.3 },
    ]);
    // An older service names no plays: none are counted, rather than guessed.
    expect(kindsOf([farm({ playedIn: undefined })]).tiles[0].plays).toBe(0);
  });

  it("starts a farm only where its founding was recorded", () => {
    expect(wasStarted(farm({}))).toBe(true);
    expect(wasStarted(farm({ row: view }))).toBe(false);
    expect(wasStarted(farm({ row: { ...own, created_at: undefined } }))).toBe(
      false,
    );
  });
});

describe("lineOf", () => {
  it("says a record in a line, and how it is shown", () => {
    expect(
      lineOf(record("toast", { words: "That wants the axe!", refusal: true })),
    ).toEqual({
      text: "✗ That wants the axe!",
      tone: "refusal",
    });
    expect(
      lineOf(record("ui", { what: "press", id: "dead:button", taken: false }))
        .text,
    ).toBe("ui press dead:button  (nothing took it)");
    expect(
      lineOf(record("repeat", { of: "deed", more: 2, span: 600 })),
    ).toEqual({
      text: "↳ deed again ×2 over 600 ms",
      tone: "repeat",
    });
    expect(
      lineOf(record("crash", { headline: "overflow", site: "farm.rs:4" })).tone,
    ).toBe("crash");
    expect(lineOf(record("stage", { from: "title", stage: "menu" })).text).toBe(
      "stage title → menu",
    );
  });

  it("says what a farm is, from its row or a guest's view", () => {
    expect(lineOf(record("farm", { farm: "ranch-1", row: own })).text).toBe(
      "farm Super: square tiles 128×128, co-op, farmer foil-pentagon (Rodrigo B), pet cat Dawg, biome s21",
    );
    expect(
      lineOf(
        record("farm", {
          farm: "ranch-1",
          row: { ...view, mode: "solo", role: "visitor", name: "Moss" },
        }),
      ).text,
    ).toBe(
      "farm Moss (kept elsewhere, visitor here): square tiles 128×128, solo, biome s21",
    );
  });

  it("shows any other kind with its own fields", () => {
    expect(lineOf(record("weather", { sky: "rain" })).text).toBe(
      'weather {"sky":"rain"}',
    );
  });
});

describe("offsetOf and buildOf", () => {
  it("counts minutes and seconds from the first record", () => {
    expect(
      offsetOf("2026-11-10T23:55:04.500Z", "2026-11-10T23:53:59.000Z"),
    ).toBe("1:05");
  });

  it("names a build as the session carries it", () => {
    expect(buildOf({ version: "0.1.0", sha: "6a7f778", profile: "ship" })).toBe(
      "0.1.0 6a7f778 ship",
    );
    expect(buildOf("0.9.1")).toBe("0.9.1");
    expect(buildOf(null)).toBe("?");
  });
});
