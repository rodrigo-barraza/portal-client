/**
 * What a Paper Tiles playtest record says, in words. Pure — no React, no I/O.
 *
 * The rules are the game repository's `scripts/playtest.py` (`farm_kind`,
 * `line_of`), which reads the same records in a terminal: a farm's kind from
 * its own saved row or from a guest's view of a farm kept elsewhere, and one
 * line a record for a session's timeline.
 */

import type {
  PlaytestFarmRow,
  PlaytestFields,
  PlaytestRecord,
} from "@/types/playtests";

/**
 * The road from the title to the farm, in the order a new player walks it
 * (the game's `BootStage`); the funnel counts the sessions that reached each.
 */
export const FUNNEL_STAGES = [
  "splash",
  "sequence",
  "title",
  "menu",
  "files",
  "ranches",
  "select",
  "pet",
  "playing",
] as const;

/** What a farm is: each `null` when its row does not say. */
export interface FarmKind {
  /** The game's own words: `square`, `hex`, `tri` or `circle`. */
  tiles: string | null;
  /** `128×128`. */
  size: string | null;
  /** `solo`, `co-op` or `versus`. */
  play: string | null;
  /** The biome's code, e.g. `s21`. */
  biome: string | null;
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

const fields = (value: unknown): PlaytestFields =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as PlaytestFields)
    : {};

/** `field: Word` out of a struct the game printed, e.g. `Board { w: 128, … }`. */
function printed(field: string, value: unknown): string | null {
  const found = new RegExp(`\\b${field}: (\\w+)`).exec(String(value ?? ""));
  return found ? found[1] : null;
}

/**
 * What a farm is, from a `farm` record's row.
 *
 * The farm's own row names each (`tile_shape` and `tile_form`, `board_w` and
 * `board_d`, `mode` and its terms' `playMode`, the map options' `biomeCode`).
 * A guest's view of a farm kept elsewhere (`kept_elsewhere`) has the same map
 * options, the farm's `mode` as its server states it (since 2026-11-15), and
 * its board and terms only as the game prints them.
 *
 * A circle farm is stored as the square lattice with `tile_form: "round"`.
 * A farm's terms read `Coop` on a solo farm too, so a row that names no mode
 * (a guest's view recorded before the game wrote one) is `versus` when its
 * terms say so, which no solo farm's do, and otherwise unknown.
 */
export function farmKind(row: PlaytestFields | null | undefined): FarmKind {
  const farm = fields(row);
  const board = farm.board;
  const form = (
    text(farm.tile_form) ??
    printed("form", board) ??
    ""
  ).toLowerCase();
  const lattice =
    text(farm.tile_shape) ?? printed("shape", board)?.toLowerCase() ?? null;
  const width = farm.board_w ?? printed("w", board);
  const depth = farm.board_d ?? printed("d", board);
  const terms = fields(farm.terms);
  const said =
    (
      text(terms.playMode) ??
      printed("play", farm.terms_now) ??
      ""
    ).toLowerCase() || null;
  let play: string | null;
  if (farm.mode === "solo") play = "solo";
  else if (farm.mode === "team") play = said;
  else play = said === "versus" ? said : null;
  return {
    tiles: form === "round" ? "circle" : lattice,
    size: width && depth ? `${width}×${depth}` : null,
    play: play === "coop" ? "co-op" : play,
    biome: text(fields(farm.options).biomeCode),
  };
}

/** The farmer's two names as a saved row writes them. */
export function farmerName(row: PlaytestFields | null | undefined): string {
  const farm = fields(row);
  return [farm.rancher_name, farm.rancher_last_name]
    .filter((name) => typeof name === "string" && name !== "")
    .join(" ");
}

/** The farm's name, else its id. */
export function farmName(farm: PlaytestFarmRow): string {
  return text(fields(farm.row).name) ?? farm.farmId;
}

/** A guest's view of a farm another game keeps. */
export function isKeptElsewhere(farm: PlaytestFarmRow): boolean {
  return fields(farm.row).kept_elsewhere === true;
}

/**
 * Whether the farm was founded while it was recorded: its own row's
 * `created_at` is no earlier than a minute before its first record (the
 * founding writes the row, and the same computer's clock times both).
 */
export function wasStarted(farm: PlaytestFarmRow): boolean {
  const created = text(fields(farm.row).created_at);
  if (!created || isKeptElsewhere(farm)) return false;
  const createdAt = Date.parse(created);
  const firstSeen = Date.parse(farm.firstSeen);
  return (
    Number.isFinite(createdAt) &&
    Number.isFinite(firstSeen) &&
    createdAt >= firstSeen - 60_000
  );
}

/**
 * The sessions that played the farm: stood on it. A session that only wrote
 * its saved row (a founding from the menu, closed before anybody walked in)
 * is none; sessions-service keeps them apart (`playedIn`).
 */
export function playsOf(farm: PlaytestFarmRow): number {
  return farm.playedIn?.length ?? 0;
}

/** Minutes the farm has been played, by the game that keeps it. */
export function playedMinutes(farm: PlaytestFarmRow): number {
  const minutes =
    fields(farm.stats).played_minutes ?? fields(farm.row).played_minutes;
  return typeof minutes === "number" && Number.isFinite(minutes) ? minutes : 0;
}

/** One value of one dimension of a farm's kind, and its farms. */
export interface KindCount {
  value: string;
  /** Farms of this kind. */
  farms: number;
  /** Of them, founded while recorded. */
  started: number;
  /** Sessions that played them. */
  plays: number;
  minutes: number;
}

export type KindDimension = keyof FarmKind;

/** Farms counted by each dimension of their kind, most farms first. */
export function kindsOf(
  farms: readonly PlaytestFarmRow[],
): Record<KindDimension, KindCount[]> {
  const tally: Record<KindDimension, Map<string, KindCount>> = {
    tiles: new Map(),
    size: new Map(),
    play: new Map(),
    biome: new Map(),
  };
  for (const farm of farms) {
    const kind = farmKind(farm.row);
    for (const dimension of Object.keys(tally) as KindDimension[]) {
      const value = kind[dimension] ?? "unknown";
      const count = tally[dimension].get(value) ?? {
        value,
        farms: 0,
        started: 0,
        plays: 0,
        minutes: 0,
      };
      count.farms += 1;
      count.started += wasStarted(farm) ? 1 : 0;
      count.plays += playsOf(farm);
      count.minutes += playedMinutes(farm);
      tally[dimension].set(value, count);
    }
  }
  const ranked = (counts: Map<string, KindCount>) =>
    [...counts.values()].sort(
      (a, b) => b.farms - a.farms || a.value.localeCompare(b.value),
    );
  return {
    tiles: ranked(tally.tiles),
    size: ranked(tally.size),
    play: ranked(tally.play),
    biome: ranked(tally.biome),
  };
}

/** A build as a session carries it: an object or a word. */
export function buildOf(build: unknown): string {
  if (build && typeof build === "object") {
    const parts = ["version", "sha", "profile"]
      .map((key) => (build as PlaytestFields)[key])
      .filter((part) => part !== undefined && part !== null && part !== "");
    return parts.length > 0 ? parts.map(String).join(" ") : "?";
  }
  return build === undefined || build === null || build === ""
    ? "?"
    : String(build);
}

const shown = (value: unknown) =>
  value === undefined || value === null ? "?" : String(value);

/** How a line of the timeline is shown. */
export type LineTone =
  "plain" | "refusal" | "crash" | "stage" | "farm" | "repeat";

/** One record as one line of a timeline, and how it is shown. */
export function lineOf(record: PlaytestRecord): {
  text: string;
  tone: LineTone;
} {
  const r = record as Record<string, unknown>;
  switch (record.k) {
    case "repeat": {
      let again = `↳ ${shown(r.of)} again ×${shown(r.more)} over ${shown(r.span)} ms`;
      if (r.mixed)
        again += ` (a flood, counted together; sums ${JSON.stringify(r.sums ?? {})})`;
      return { text: again, tone: "repeat" };
    }
    case "claim":
      return {
        text: `claim ${shown(r.kind)} ${shown(r.what)} ×${shown(r.units)}`,
        tone: "plain",
      };
    case "claimed":
      return {
        text: `claimed ${shown(r.what)}: won ${shown(r.won)} of ${shown(r.asked)}`,
        tone: "plain",
      };
    case "ui": {
      const said = r.value !== undefined ? ` = ${JSON.stringify(r.value)}` : "";
      const untaken = r.taken === false ? "  (nothing took it)" : "";
      return {
        text: `ui ${shown(r.what)} ${shown(r.id)}${said}${untaken}`,
        tone: "plain",
      };
    }
    case "deed": {
      const detail = Object.entries(fields(r.with))
        .slice(0, 6)
        .map(([key, value]) => `${key}=${String(value)}`)
        .join(" ");
      return {
        text: `deed ${shown(r.kind)}${detail ? ` ${detail}` : ""}`,
        tone: "plain",
      };
    }
    case "toast":
      return r.refusal
        ? {
            text: `✗ ${text(r.words) ?? "(a refusal with no words)"}`,
            tone: "refusal",
          }
        : { text: `• ${shown(r.words)}`, tone: "plain" };
    case "stage":
      return {
        text: `stage ${text(r.from) ?? "·"} → ${shown(r.stage)}`,
        tone: "stage",
      };
    case "edge":
      return {
        text: `${shown(r.what)}: ${text(r.from) ?? "·"} → ${text(r.to) ?? "·"}`,
        tone: "plain",
      };
    case "snap":
      if (r.stage !== undefined && r.space === undefined)
        return { text: `snap (on ${shown(r.stage)})`, tone: "plain" };
      return {
        text:
          `snap ${shown(r.space)} ${JSON.stringify(r.tile ?? null)} ${shown(r.seat)} stamina ${shown(r.stamina)} ` +
          `coins ${shown(r.coins)} tool ${shown(r.tool)} day ${shown(r.day)} ${shown(r.clock)}`,
        tone: "plain",
      };
    case "stats":
      return {
        text:
          `stats played ${shown(r.played_minutes)} min, day ${shown(r.day)} ${shown(r.season)} ` +
          `year ${shown(r.year)}, coins ${shown(r.coins)}, animals ${JSON.stringify(r.animals ?? {})}`,
        tone: "plain",
      };
    case "farm": {
      const row = fields(r.row);
      const kind = farmKind(row);
      const name = text(row.name) ?? shown(record.farm);
      const what = `${shown(kind.tiles)} tiles ${shown(kind.size)}, ${shown(kind.play)}`;
      if (row.kept_elsewhere === true) {
        const here = text(row.role) ? `, ${String(row.role)} here` : "";
        return {
          text: `farm ${name} (kept elsewhere${here}): ${what}, biome ${shown(kind.biome)}`,
          tone: "farm",
        };
      }
      return {
        text:
          `farm ${name}: ${what}, farmer ${shown(row.rancher)} (${farmerName(row)}), ` +
          `pet ${shown(row.pet)} ${text(row.pet_name) ?? ""}, biome ${shown(kind.biome)}`,
        tone: "farm",
      };
    }
    case "settings":
      return {
        text: `settings changed ${(Array.isArray(r.changed) ? r.changed : []).join(", ")}`,
        tone: "plain",
      };
    case "account":
      return {
        text: `account ${shown(r.id)} ${text(r.name) ?? ""}`.trimEnd(),
        tone: "plain",
      };
    case "session":
      return {
        text: `session opens: ${buildOf(r.build)} ${text(r.os) ?? ""} ${shown(r.threads)} threads`,
        tone: "plain",
      };
    case "end":
      return { text: `end (${shown(r.reason)})`, tone: "plain" };
    case "crash":
      return {
        text: `CRASH ${shown(r.headline)} at ${shown(r.site)}`,
        tone: "crash",
      };
    default: {
      const rest = Object.fromEntries(
        Object.entries(r).filter(
          ([key]) => !["t", "k", "m", "farm", "_id"].includes(key),
        ),
      );
      return {
        text: `${record.k} ${JSON.stringify(rest).slice(0, 160)}`,
        tone: "plain",
      };
    }
  }
}

/** Minutes and seconds from `first`, e.g. `  12:05`. */
export function offsetOf(at: string, first: string): string {
  const seconds = Math.max(0, (Date.parse(at) - Date.parse(first)) / 1000);
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
