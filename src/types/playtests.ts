// ============================================================
// Playtests — what Paper Tiles' tester builds record
// ============================================================
// The shapes sessions-service answers at GET /stats/game/*
// (its src/services/GameStatsService.ts), which the portal's
// admin-only /api/playtests/* route passes through. Every
// answer is `{ success: true, data }`. A tester's build sends
// every action home; the full game records nothing.
// ============================================================

/** A record's own fields, as the game wrote them. */
export type PlaytestFields = Record<string, unknown>;

/** A tester's Steam account: `{ id: "steam:…", name }`. */
export interface PlaytestAccount {
  id?: string;
  name?: string;
}

/** One run of a tester's game, from the title on. */
export interface PlaytestSessionRow {
  sessionId: string;
  install: string;
  account: PlaytestAccount | null;
  country: string | null;
  /** The game's build: `{ version, sha, profile }`, or a word. */
  build: unknown;
  firstSeen: string;
  lastSeen: string;
  durationMs: number;
  /** Records stored. */
  events: number;
  endedAt: string | null;
  /** `quit` or `error`, when the game closed itself. */
  endReason: unknown;
  crashedAt: string | null;
  farms: string[];
}

export interface PlaytestSessionsPage {
  sessions: PlaytestSessionRow[];
  total: number;
  limit: number;
  offset: number;
}

/** A record as stored: `t` as ISO, the kind in `k`, its own fields beside. */
export interface PlaytestRecord {
  _id: string;
  t: string;
  k: string;
  farm?: string;
  [field: string]: unknown;
}

export interface PlaytestSessionDetail {
  session: PlaytestSessionRow & {
    facts: PlaytestFields | null;
    crash: PlaytestFields | null;
    lastStats: PlaytestFields | null;
  };
  /** In time order. */
  events: PlaytestRecord[];
  /** More records than the service sends at once. */
  truncated: boolean;
  /** When truncated, the cursor (`?after=`) of the records that follow. */
  next?: string | null;
}

/**
 * One farm, as the game that keeps it last told it (a co-op farm's
 * keeper's row and stats come first; a guest's view only while no
 * keeper has recorded it).
 */
export interface PlaytestFarmRow {
  farmId: string;
  install: string;
  /** Every install that recorded it: a co-op farm has several. */
  installs: string[];
  account: PlaytestAccount | null;
  /** The install whose game keeps the farm, or null. */
  keeper: string | null;
  /** The farm's saved row, or a guest's view of it (`kept_elsewhere`). */
  row: PlaytestFields | null;
  rowAt: string | null;
  stats: PlaytestFields | null;
  statsAt: string | null;
  statsFrom: string | null;
  /** Every session that named it, a write of its saved row included. */
  sessions: string[];
  /** The sessions that stood on it: its plays (missing from older services). */
  playedIn?: string[];
  /** The last record made standing on it, or null if nobody has. */
  lastPlayed?: string | null;
  firstSeen: string;
  lastSeen: string;
}

export interface PlaytestFarmsPage {
  farms: PlaytestFarmRow[];
  total: number;
  limit: number;
  offset: number;
}

/** Records of one kind or row: `times` counts the repeats folded in. */
export interface PlaytestTopCounts {
  count: number;
  times: number;
  sessions: number;
}

export interface PlaytestSummary {
  range: { from: string | null; to: string; tz: string };
  sessions: number;
  installs: number;
  accounts: number;
  crashed: number;
  events: number;
  actions: number;
  kinds: { kind: unknown; count: number; times: number }[];
  /** Lines the game said no with, by their words. */
  refusals: (PlaytestTopCounts & { words: unknown })[];
  ui: (PlaytestTopCounts & { id: unknown; what: unknown[]; untaken: number })[];
  deeds: (PlaytestTopCounts & { kind: unknown })[];
  perDay: { day: string; sessions: number }[];
  /** For each stage a record named, the sessions that reached it. */
  funnel: { stage: unknown; sessions: number }[];
}

/** A tester's Submit Feedback report, without its screenshot's bytes. */
export interface PlaytestFeedbackRow {
  id: string;
  t: string;
  receivedAt: string;
  install: string;
  session: string | null;
  country: string | null;
  text: string;
  facts: PlaytestFields;
  shot: { width: number; height: number; bytes: number } | null;
}

export interface PlaytestFeedbackPage {
  /** Newest first. */
  reports: PlaytestFeedbackRow[];
  /** Older reports exist: the next page is `before` the last one's `t`. */
  more: boolean;
}
