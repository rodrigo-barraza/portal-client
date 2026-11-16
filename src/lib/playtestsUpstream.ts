// ============================================================
// Playtest records — what /api/playtests/* may read, and from where
// ============================================================
// A tester's build of Paper Tiles sends every action home to
// sessions-service, whose GET /stats/game/* answers only with
// its stats secret. Testers' Steam names and everything they
// did are no one else's to read, so the route reads them for
// the admin alone: the role from accounts-service in the
// session (or a private-network host, the middleware's own
// trust, as the /web-analytics gate), checked on every request
// and not only by the page. The secret stays on this server.
// ============================================================

import { headers } from "next/headers";
import { auth } from "@/auth";
import { canAccessAdminSide } from "@/utils/adminAccess";

/** The game stats paths the route reads, and nothing else. */
const PATHS = [
  /^summary$/,
  /^sessions$/,
  /^sessions\/[0-9a-f]{32}$/,
  /^farms$/,
  /^feedback$/,
  /^feedback\/[0-9a-f]{32}$/,
  /^feedback\/[0-9a-f]{32}\/shot$/,
];

/** The query parameters sessions-service's game stats read. */
const QUERY_KEYS = [
  "period",
  "from",
  "to",
  "tz",
  "limit",
  "offset",
  "install",
  "account",
  "before",
  "after",
  "order",
];

/** Whether `path` (below /stats/game/) is one the route reads. */
export function isPlaytestPath(path: string): boolean {
  return PATHS.some((allowed) => allowed.test(path));
}

/** The sessions-service URL for a game stats path, with the query it reads. */
export function upstreamUrl(
  base: string,
  path: string,
  query: URLSearchParams,
): URL {
  const url = new URL(`${base.replace(/\/+$/, "")}/stats/game/${path}`);
  for (const key of QUERY_KEYS) {
    const value = query.get(key);
    if (value !== null && value !== "") url.searchParams.set(key, value);
  }
  return url;
}

/** Whether this request may read the playtest records: the admin gate. */
export async function mayReadPlaytests(): Promise<boolean> {
  const [session, headerList] = await Promise.all([auth(), headers()]);
  return canAccessAdminSide({
    roles: session?.user?.roles,
    host: headerList.get("host"),
  });
}
